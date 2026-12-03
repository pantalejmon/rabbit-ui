import { buildTopology } from '@rabbit-ui/core/topology/build';
import type { UpdateSource } from '@rabbit-ui/core/topology/contract';
import type { Topology } from '@rabbit-ui/core/topology/model';
import type { FastifyBaseLogger } from 'fastify';
import type { ConnectionRegistry } from '../connections/connection-registry.js';
import { EventWatcher, type EventWatcherState } from './event-watcher.js';
import { TopologyFeed, type Send } from './topology-feed.js';
import { fetchRaw, toBuildInput } from './topology-source.js';

export interface HubOptions {
  /** Lower bound for client-requested intervals. */
  minIntervalMs: number;
  defaultIntervalMs: number;
  /** With live events, bindings and policies are still re-read this often as a safety net. */
  structureResyncMs: number;
  /** Delay before refreshing after an event – coalesces bursts (e.g. a definitions import). */
  eventDebounceMs: number;
}

const DEFAULTS: HubOptions = {
  minIntervalMs: 2_000,
  defaultIntervalMs: 5_000,
  structureResyncMs: 60_000,
  eventDebounceMs: 300,
};

/**
 * Keeps one poller per (connection, vhost) no matter how many browsers watch
 * it, and pushes structure / stats updates to all of them.
 */
export class TopologyHub {
  private readonly feeds = new Map<string, TopologyFeed>();
  private readonly watchers = new Map<
    string,
    { watcher: EventWatcher; state: EventWatcherState }
  >();
  private readonly opts: HubOptions;
  /** Connections where capability detection said the event exchange plugin is off. */
  private readonly eventsUnavailable = new Set<string>();

  constructor(
    readonly registry: ConnectionRegistry,
    readonly log: FastifyBaseLogger,
    opts: Partial<HubOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  /** One-shot topology (REST). */
  async fetch(connId: string, vhost: string): Promise<Topology> {
    const raw = await fetchRaw(this.registry, connId, vhost, true);
    return buildTopology({ vhost, ...toBuildInput(raw) });
  }

  subscribe(connId: string, vhost: string, intervalMs: number | undefined, send: Send): () => void {
    this.registry.get(connId); // throws for unknown connections
    const key = `${connId}\0${vhost}`;
    let feed = this.feeds.get(key);
    if (!feed) {
      feed = new TopologyFeed(this, connId, vhost, this.opts);
      this.feeds.set(key, feed);
      this.ensureWatcher(connId);
    }
    const interval = Math.max(this.opts.minIntervalMs, intervalMs ?? this.opts.defaultIntervalMs);
    const unsubscribe = feed.add(send, interval);
    return () => {
      unsubscribe();
      if (feed.empty) {
        feed.stop();
        this.feeds.delete(key);
        if (![...this.feeds.values()].some((f) => f.connId === connId)) {
          void this.dropWatcher(connId);
        }
      }
    };
  }

  sourceFor(connId: string, intervalMs: number): UpdateSource {
    const conn = this.registry.get(connId);
    const w = this.watchers.get(connId);
    if (w?.state.status === 'active') {
      return { mode: 'events', intervalMs };
    }
    const note = !conn.amqpUrl
      ? 'No AMQP URL configured for this connection – structure changes are polled'
      : w?.state.status === 'failed'
        ? w.state.reason
        : this.eventsUnavailable.has(connId)
          ? 'rabbitmq_event_exchange is not enabled – structure changes are polled'
          : 'Connecting to the event exchange…';
    return { mode: 'polling', intervalMs, note };
  }

  /** True when structure changes are signalled by events, so bindings need not be polled. */
  eventsActive(connId: string): boolean {
    return this.watchers.get(connId)?.state.status === 'active';
  }

  private ensureWatcher(connId: string) {
    if (this.watchers.has(connId)) {
      return;
    }
    const url = this.registry.eventsUrl(connId);
    if (!url) {
      return;
    }
    void this.registry
      .capabilities(connId)
      .then((caps) => {
        if (caps.features.events.status === 'unavailable') {
          this.eventsUnavailable.add(connId);
          this.forFeeds(connId, (f) => f.announceSource());
          return;
        }
        if (this.watchers.has(connId)) {
          return;
        }
        if (![...this.feeds.values()].some((f) => f.connId === connId)) {
          return;
        } // nobody left
        const entry: { watcher: EventWatcher; state: EventWatcherState } = {
          state: { status: 'connecting' },
          watcher: new EventWatcher(
            url,
            {
              onEvent: (e) =>
                this.forFeeds(
                  connId,
                  (f) => (e.vhost === undefined || e.vhost === f.vhost) && f.invalidate(),
                ),
              onResync: () => this.forFeeds(connId, (f) => f.invalidate()),
              onState: (s) => {
                entry.state = s;
                this.forFeeds(connId, (f) => f.announceSource());
              },
            },
            this.log,
          ),
        };
        this.watchers.set(connId, entry);
        return entry.watcher.start();
      })
      .catch((err: unknown) => this.log.debug({ err }, 'cannot start event watcher'));
  }

  private async dropWatcher(connId: string) {
    const w = this.watchers.get(connId);
    this.watchers.delete(connId);
    await w?.watcher.close();
  }

  private forFeeds(connId: string, fn: (f: TopologyFeed) => unknown) {
    for (const f of this.feeds.values()) {
      if (f.connId === connId) {
        fn(f);
      }
    }
  }

  async close() {
    for (const f of this.feeds.values()) {
      f.stop();
    }
    this.feeds.clear();
    await Promise.all([...this.watchers.keys()].map((id) => this.dropWatcher(id)));
  }
}
