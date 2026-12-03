import { buildTopology, extractStats, structureKey } from '@rabbit-ui/core/topology/build';
import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract';
import type { Topology } from '@rabbit-ui/core/topology/model';
import type { Caller } from '../../platform/auth/caller.js';
import { toProblem } from '../../platform/http/problem.js';
import type { HubOptions, TopologyHub } from './topology-hub.js';
import { fetchRaw, toBuildInput, type RawTopology } from './topology-source.js';

export type Send = (e: TopologyStreamEvent) => void;

/** One poller for one (connection, vhost), shared by every browser that watches it. */
export class TopologyFeed {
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
    /** Whose credentials the feed polls with; feeds of one scope share an event watcher. */
    readonly caller: Caller,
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
    send({ type: 'source', source: this.hub.sourceFor(this, this.interval) });
    if (this.topology) {
      send({ type: 'topology', topology: this.topology });
    }
    if (!this.running && !this.timer) {
      this.schedule(0);
    }
    return () => this.subs.delete(send);
  }

  /** Structure may have changed – refresh soon. */
  invalidate() {
    this.structureDirty = true;
    this.schedule(this.opts.eventDebounceMs);
  }

  announceSource() {
    this.broadcast({ type: 'source', source: this.hub.sourceFor(this, this.interval) });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    if (this.stopped) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private broadcast(e: TopologyStreamEvent) {
    for (const send of this.subs.keys()) {
      send(e);
    }
  }

  private async tick() {
    this.timer = undefined;
    if (this.running || this.stopped) {
      return;
    }
    this.running = true;
    try {
      const now = Date.now();
      const structure =
        !this.hub.eventsActive(this) ||
        this.structureDirty ||
        now - this.lastStructureAt > this.opts.structureResyncMs;
      this.structureDirty = false;
      this.raw = await fetchRaw(
        this.hub.registry,
        this.caller,
        this.connId,
        this.vhost,
        structure,
        this.raw,
      );
      if (structure) {
        this.lastStructureAt = now;
      }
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
        if (this.structureDirty && this.failures === 0) {
          this.schedule(this.opts.eventDebounceMs);
        }
        // Back off while the broker is failing.
        else {
          this.schedule(Math.min(this.interval * 2 ** Math.min(this.failures, 3), 60_000));
        }
      }
    }
  }
}
