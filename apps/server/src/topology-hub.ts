import {
  buildTopology,
  extractStats,
  isManagementApiError,
  mergeShovels,
  structureKey,
  type Binding,
  type Exchange,
  type Policy,
  type Queue,
  type RuntimeParameter,
  type ShovelStatus,
  type ShovelValue,
  type Topology,
  type TopologyStreamEvent,
  type UpdateSource,
} from '@rabbit-ui/core';
import type { FastifyBaseLogger } from 'fastify';
import type { ConnectionRegistry } from './connections.js';
import { EventWatcher, type EventWatcherState } from './events.js';
import { toProblem } from './problems.js';

const QUEUE_COLUMNS = [
  'name',
  'vhost',
  'type',
  'durable',
  'auto_delete',
  'exclusive',
  'arguments',
  'policy',
  'operator_policy',
  'effective_policy_definition',
  'node',
  'leader',
  'members',
  'state',
  'messages',
  'messages_ready',
  'messages_unacknowledged',
  'consumers',
  'consumer_utilisation',
  'message_stats.publish_details.rate',
  'message_stats.deliver_get_details.rate',
  'message_stats.ack_details.rate',
  'message_stats.redeliver_details.rate',
];
const EXCHANGE_COLUMNS = [
  'name',
  'vhost',
  'type',
  'durable',
  'auto_delete',
  'internal',
  'arguments',
  'policy',
  'message_stats.publish_in_details.rate',
  'message_stats.publish_out_details.rate',
];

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

type Send = (e: TopologyStreamEvent) => void;

/**
 * Keeps one poller per (connection, vhost) no matter how many browsers watch
 * it, and pushes structure / stats updates to all of them.
 */
export class TopologyHub {
  private readonly feeds = new Map<string, Feed>();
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
      feed = new Feed(this, connId, vhost, this.opts);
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
        if (![...this.feeds.values()].some((f) => f.connId === connId))
          void this.dropWatcher(connId);
      }
    };
  }

  sourceFor(connId: string, intervalMs: number): UpdateSource {
    const conn = this.registry.get(connId);
    const w = this.watchers.get(connId);
    if (w?.state.status === 'active') return { mode: 'events', intervalMs };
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
    if (this.watchers.has(connId)) return;
    const url = this.registry.eventsUrl(connId);
    if (!url) return;
    void this.registry
      .capabilities(connId)
      .then((caps) => {
        if (caps.features.events.status === 'unavailable') {
          this.eventsUnavailable.add(connId);
          this.forFeeds(connId, (f) => f.announceSource());
          return;
        }
        if (this.watchers.has(connId)) return;
        if (![...this.feeds.values()].some((f) => f.connId === connId)) return; // nobody left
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

  private forFeeds(connId: string, fn: (f: Feed) => unknown) {
    for (const f of this.feeds.values()) if (f.connId === connId) fn(f);
  }

  async close() {
    for (const f of this.feeds.values()) f.stop();
    this.feeds.clear();
    await Promise.all([...this.watchers.keys()].map((id) => this.dropWatcher(id)));
  }
}

interface RawTopology {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
  policies: Policy[];
  operatorPolicies: Policy[];
  shovelDefs: Array<RuntimeParameter<ShovelValue>> | undefined;
  shovelStatus: ShovelStatus[] | undefined;
}

function toBuildInput(raw: RawTopology) {
  const { shovelDefs, shovelStatus, ...rest } = raw;
  const shovels = shovelDefs || shovelStatus ? mergeShovels(shovelDefs, shovelStatus) : undefined;
  return { ...rest, shovels };
}

async function fetchRaw(
  registry: ConnectionRegistry,
  connId: string,
  vhost: string,
  structure: boolean,
  previous?: RawTopology,
): Promise<RawTopology> {
  const c = registry.client(connId);
  /** Policies are optional context – a user without access still gets a graph. */
  const optional = <T>(p: Promise<T[]>) =>
    p.catch((e: unknown) => {
      if (
        isManagementApiError(e) &&
        (e.kind === 'forbidden' || e.kind === 'unauthorized' || e.kind === 'not_found')
      )
        return [] as T[];
      throw e;
    });
  const maybe = <T>(p: Promise<T[]>) =>
    p.catch((e: unknown) => {
      if (
        isManagementApiError(e) &&
        (e.kind === 'forbidden' || e.kind === 'unauthorized' || e.kind === 'not_found')
      )
        return undefined;
      throw e;
    });
  const needStructure = structure || !previous;
  const [exchanges, queues, bindings, policies, operatorPolicies, shovelDefs, shovelStatus] =
    await Promise.all([
      c.exchanges(vhost, { columns: EXCHANGE_COLUMNS }),
      c.queues(vhost, { columns: QUEUE_COLUMNS }),
      needStructure ? c.bindings(vhost) : Promise.resolve(previous!.bindings),
      needStructure ? optional(c.policies(vhost)) : Promise.resolve(previous!.policies),
      needStructure
        ? optional(c.operatorPolicies(vhost))
        : Promise.resolve(previous!.operatorPolicies),
      // Shovels are listed for all vhosts: one defined elsewhere may read from or write to this one.
      needStructure
        ? maybe(c.parameters<ShovelValue>('shovel'))
        : Promise.resolve(previous!.shovelDefs),
      // Status changes (running → terminated) emit no events – poll every tick.
      maybe(c.shovels()),
    ]);
  return { exchanges, queues, bindings, policies, operatorPolicies, shovelDefs, shovelStatus };
}

class Feed {
  private readonly subs = new Map<Send, number>();
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = false;
  private raw: RawTopology | undefined;
  private topology: Topology | undefined;
  private key: string | undefined;
  private structureDirty = true;
  private lastStructureAt = 0;
  private failures = 0;

  constructor(
    private readonly hub: TopologyHub,
    readonly connId: string,
    readonly vhost: string,
    private readonly opts: HubOptions,
  ) {}

  get empty() {
    return this.subs.size === 0;
  }

  private get interval() {
    return Math.min(...this.subs.values());
  }

  add(send: Send, interval: number): () => void {
    this.subs.set(send, interval);
    send({ type: 'source', source: this.hub.sourceFor(this.connId, this.interval) });
    if (this.topology) {
      send({ type: 'topology', topology: this.topology });
    }
    if (!this.running && !this.timer) this.schedule(0);
    return () => this.subs.delete(send);
  }

  /** Structure may have changed – refresh soon. */
  invalidate() {
    this.structureDirty = true;
    this.schedule(this.opts.eventDebounceMs);
  }

  announceSource() {
    this.broadcast({ type: 'source', source: this.hub.sourceFor(this.connId, this.interval) });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private broadcast(e: TopologyStreamEvent) {
    for (const send of this.subs.keys()) send(e);
  }

  private async tick() {
    this.timer = undefined;
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      const now = Date.now();
      const structure =
        !this.hub.eventsActive(this.connId) ||
        this.structureDirty ||
        now - this.lastStructureAt > this.opts.structureResyncMs;
      this.structureDirty = false;
      this.raw = await fetchRaw(this.hub.registry, this.connId, this.vhost, structure, this.raw);
      if (structure) this.lastStructureAt = now;
      const topology = buildTopology({ vhost: this.vhost, ...toBuildInput(this.raw) });
      const key = structureKey(topology);
      if (key !== this.key) {
        this.key = key;
        this.topology = topology;
        this.broadcast({ type: 'topology', topology });
      } else {
        this.topology = { ...this.topology!, nodes: topology.nodes };
        this.broadcast({ type: 'stats', stats: extractStats(topology), at: topology.generatedAt });
      }
      this.failures = 0;
    } catch (e) {
      this.failures++;
      this.broadcast({ type: 'problem', problem: toProblem(e).body });
    } finally {
      this.running = false;
      if (!this.stopped && this.subs.size > 0) {
        if (this.structureDirty && this.failures === 0) this.schedule(this.opts.eventDebounceMs);
        // Back off while the broker is failing.
        else this.schedule(Math.min(this.interval * 2 ** Math.min(this.failures, 3), 60_000));
      }
    }
  }
}
