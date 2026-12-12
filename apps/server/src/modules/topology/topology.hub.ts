import { buildTopology } from '@rabbit-ui/core/topology/build.logic';
import type { UpdateSource } from '@rabbit-ui/core/topology/contract.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { FastifyBaseLogger } from 'fastify';
import type { Caller } from '../../platform/auth/caller.dto.js';
import { brokerScope } from '../../platform/auth/caller.logic.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { EventWatcherState } from './event-watcher.dto.js';
import { EventWatcher } from './event.watcher.js';
import type { Send } from './topology-feed.dto.js';
import { TopologyFeed } from './topology.feed.js';
import type { HubOptions } from './topology-hub.dto.js';
import { toBuildInput } from './topology-source.logic.js';
import { TopologySource } from './topology.source.js';

const DEFAULTS: HubOptions = {
  minIntervalMs: 2_000,
  defaultIntervalMs: 5_000,
  structureResyncMs: 60_000,
  eventDebounceMs: 300,
};

/** Feeds and event watchers are shared by everyone using the same broker credentials. */
const watcherKey = (connId: string, caller: Caller) => `${connId}\0${brokerScope(caller)}`;

/**
 * Keeps one poller per (connection, vhost, broker credentials) no matter how many browsers watch
 * it, and pushes structure / stats updates to all of them. With shared connection credentials
 * that is one per (connection, vhost); in `auth.mode: rabbitmq` each broker user gets their own,
 * so nobody sees what their permissions would hide.
 */
export class TopologyHub {
  private readonly feeds = new Map<string, TopologyFeed>();
  private readonly watchers = new Map<
    string,
    { watcher: EventWatcher; state: EventWatcherState }
  >();
  private readonly opts: HubOptions;
  /** Where every feed of this hub reads its vhost's objects. */
  readonly source: TopologySource;
  /** Watcher keys where capability detection said the event exchange plugin is off. */
  private readonly eventsUnavailable = new Set<string>();

  constructor(
    readonly registry: ConnectionRegistry,
    readonly log: FastifyBaseLogger,
    opts: Partial<HubOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
    this.source = new TopologySource(registry);
  }

  /** One-shot topology (REST). */
  async fetch(caller: Caller, connId: string, vhost: string): Promise<Topology> {
    const raw = await this.source.read(caller, connId, vhost, true);
    return buildTopology({ vhost, ...toBuildInput(raw) });
  }

  subscribe(
    caller: Caller,
    connId: string,
    vhost: string,
    intervalMs: number | undefined,
    send: Send,
  ): () => void {
    this.registry.get(connId); // throws for unknown connections
    const wKey = watcherKey(connId, caller);
    const key = `${wKey}\0${vhost}`;
    let feed = this.feeds.get(key);
    if (!feed) {
      feed = new TopologyFeed(this, caller, connId, vhost, this.opts);
      this.feeds.set(key, feed);
      this.ensureWatcher(caller, connId);
    }
    const interval = Math.max(this.opts.minIntervalMs, intervalMs ?? this.opts.defaultIntervalMs);
    const unsubscribe = feed.add(send, interval);
    return () => {
      unsubscribe();
      if (feed.empty) {
        feed.stop();
        this.feeds.delete(key);
        if (!this.hasFeeds(wKey)) {
          void this.dropWatcher(wKey);
        }
      }
    };
  }

  sourceFor(feed: TopologyFeed, intervalMs: number): UpdateSource {
    const conn = this.registry.get(feed.connId);
    const wKey = watcherKey(feed.connId, feed.caller);
    const watcher = this.watchers.get(wKey);
    if (watcher?.state.status === 'active') {
      return { mode: 'events', intervalMs, ...feed.statsSource };
    }
    const note = !conn.amqpUrl
      ? 'No AMQP URL configured for this connection – structure changes are polled'
      : watcher?.state.status === 'failed'
        ? watcher.state.reason
        : this.eventsUnavailable.has(wKey)
          ? 'rabbitmq_event_exchange is not enabled – structure changes are polled'
          : 'Connecting to the event exchange…';
    return { mode: 'polling', intervalMs, note, ...feed.statsSource };
  }

  /** True when structure changes are signalled by events, so bindings need not be polled. */
  eventsActive(feed: TopologyFeed): boolean {
    return this.watchers.get(watcherKey(feed.connId, feed.caller))?.state.status === 'active';
  }

  private ensureWatcher(caller: Caller, connId: string) {
    const wKey = watcherKey(connId, caller);
    if (this.watchers.has(wKey)) {
      return;
    }
    const url = this.registry.eventsUrl(connId, caller);
    if (!url) {
      return;
    }
    void this.registry
      .capabilities(connId, caller)
      .then((caps) => {
        if (caps.features.events.status === 'unavailable') {
          this.eventsUnavailable.add(wKey);
          this.forFeeds(wKey, (feed) => feed.announceSource());
          return;
        }
        if (this.watchers.has(wKey)) {
          return;
        }
        if (!this.hasFeeds(wKey)) {
          return;
        } // nobody left
        const entry: { watcher: EventWatcher; state: EventWatcherState } = {
          state: { status: 'connecting' },
          watcher: new EventWatcher(
            url,
            {
              onEvent: (brokerEvent) =>
                this.forFeeds(
                  wKey,
                  (feed) =>
                    (brokerEvent.vhost === undefined || brokerEvent.vhost === feed.vhost) &&
                    feed.invalidate(),
                ),
              onResync: () => this.forFeeds(wKey, (feed) => feed.invalidate()),
              onState: (watcherState) => {
                entry.state = watcherState;
                this.forFeeds(wKey, (feed) => feed.announceSource());
              },
            },
            this.log,
          ),
        };
        this.watchers.set(wKey, entry);
        return entry.watcher.start();
      })
      .catch((err: unknown) => this.log.debug({ err }, 'cannot start event watcher'));
  }

  private async dropWatcher(wKey: string) {
    const watcher = this.watchers.get(wKey);
    this.watchers.delete(wKey);
    await watcher?.watcher.close();
  }

  private hasFeeds(wKey: string): boolean {
    return [...this.feeds.values()].some((feed) => watcherKey(feed.connId, feed.caller) === wKey);
  }

  private forFeeds(wKey: string, fn: (feed: TopologyFeed) => unknown) {
    for (const feed of this.feeds.values()) {
      if (watcherKey(feed.connId, feed.caller) === wKey) {
        fn(feed);
      }
    }
  }

  async close(): Promise<void> {
    for (const feed of this.feeds.values()) {
      feed.stop();
    }
    this.feeds.clear();
    await Promise.all([...this.watchers.keys()].map((id) => this.dropWatcher(id)));
  }
}
