import { buildTopology, extractStats, structureKey } from '@rabbit-ui/core/topology/build.logic';
import type { TopologyStreamEvent, UpdateSource } from '@rabbit-ui/core/topology/contract.dto';
import type { NodeStats, Topology } from '@rabbit-ui/core/topology/model.dto';
import { changedStats } from '@rabbit-ui/core/topology/stats-delta.logic';
import type { Caller } from '../../platform/auth/caller.dto.js';
import { runAs } from '../../platform/call-origin.util.js';
import { toProblem } from '../../platform/http/problem.logic.js';
import type { PrometheusSource } from '../connections/connection-client.dto.js';
import { PrometheusStats } from './prometheus.stats.js';
import { PromqlStats } from './promql.stats.js';
import type { StatsReader } from './stats-reader.dto.js';
import type { Send } from './topology-feed.dto.js';
import type { HubOptions } from './topology-hub.dto.js';
import type { TopologyHub } from './topology.hub.js';
import type { RawTopology } from './topology-source.dto.js';
import { toBuildInput } from './topology-source.logic.js';

/** One poller for one (connection, vhost), shared by every browser that watches it. */
export class TopologyFeed {
  private readonly subs = new Map<Send, number>();
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = false;
  private raw: RawTopology | undefined;
  private topology: Topology | undefined;
  /** The stats every subscriber has: from the last topology or stats event. */
  private sentStats: Record<string, NodeStats> = {};
  private key: string | undefined;
  private structureDirty = true;
  private lastStructureAt = 0;
  private failures = 0;
  /** Reads the connection's Prometheus source; made again when the source changes (an edit). */
  private prometheus: { source: PrometheusSource; reader: StatsReader | undefined } | undefined;
  /** The stats source subscribers were last told about, to announce only changes. */
  private announcedStats: string | undefined;

  constructor(
    private readonly hub: TopologyHub,
    /** Whose credentials the feed polls with; feeds of one scope share an event watcher. */
    readonly caller: Caller,
    readonly connId: string,
    readonly vhost: string,
    private readonly opts: HubOptions,
  ) {}

  get empty(): boolean {
    return this.subs.size === 0;
  }

  private get interval() {
    return Math.min(...this.subs.values());
  }

  add(send: Send, interval: number): () => void {
    this.subs.set(send, interval);
    this.announcedStats = JSON.stringify(this.statsSource);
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
  invalidate(): void {
    this.structureDirty = true;
    this.schedule(this.opts.eventDebounceMs);
  }

  announceSource(): void {
    this.announcedStats = JSON.stringify(this.statsSource);
    this.broadcast({ type: 'source', source: this.hub.sourceFor(this, this.interval) });
  }

  /**
   * Where counts and rates come from, and why Prometheus failed if it did. Asks the connection
   * rather than the feed's reader: the first `source` event goes out before the first reading.
   */
  get statsSource(): Pick<UpdateSource, 'stats' | 'rates' | 'statsProblem'> {
    if (this.hub.registry.prometheusSource(this.connId).kind === 'none') {
      return { stats: 'management', rates: 'management' };
    }
    const reader = this.prometheus?.reader;
    const problem = reader?.problem;
    return {
      stats: 'prometheus',
      rates: reader?.hasRates ? 'prometheus' : 'management',
      ...(problem !== undefined && { statsProblem: problem }),
    };
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    if (this.stopped) {
      return;
    }
    clearTimeout(this.timer);
    // a timer set during a request would carry that user along: polling is the feed's own work
    this.timer = setTimeout(
      () => runAs({ background: 'Live topology' }, () => void this.tick()),
      ms,
    );
  }

  private broadcast(event: TopologyStreamEvent) {
    for (const send of this.subs.keys()) {
      send(event);
    }
  }

  /** Stats from the connection's Prometheus source, when it has one; an edit may change it. */
  private async withPrometheusStats(topology: Topology): Promise<Topology> {
    const source = this.hub.registry.prometheusSource(this.connId);
    if (this.prometheus?.source !== source) {
      this.prometheus = { source, reader: this.readerFor(source) };
    }
    const reader = this.prometheus.reader;
    const result = reader ? await reader.apply(topology) : topology;
    if (JSON.stringify(this.statsSource) !== this.announcedStats) {
      this.announceSource();
    }
    return result;
  }

  private readerFor(source: PrometheusSource): StatsReader | undefined {
    switch (source.kind) {
      case 'none':
        return undefined;
      case 'nodes':
        return new PrometheusStats(source.clients, this.vhost);
      case 'server':
        return new PromqlStats(source.client, source.selector, this.vhost);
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
      this.raw = await this.hub.source.read(
        this.caller,
        this.connId,
        this.vhost,
        structure,
        this.raw,
      );
      if (structure) {
        this.lastStructureAt = now;
      }
      const topology = await this.withPrometheusStats(
        buildTopology({ vhost: this.vhost, ...toBuildInput(this.raw) }),
      );
      const key = structureKey(topology);
      const stats = extractStats(topology);
      if (key !== this.key) {
        this.key = key;
        this.topology = topology;
        this.broadcast({ type: 'topology', topology });
      } else {
        this.topology = { ...this.topology!, nodes: topology.nodes };
        // only what changed: on 5 000 queues most figures stand still between ticks
        this.broadcast({
          type: 'stats',
          stats: changedStats(this.sentStats, stats),
          at: topology.generatedAt,
        });
      }
      this.sentStats = stats;
      this.failures = 0;
    } catch (error) {
      this.failures++;
      this.broadcast({ type: 'problem', problem: toProblem(error).body });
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
