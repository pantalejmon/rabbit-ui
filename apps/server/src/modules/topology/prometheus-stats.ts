import {
  isBrokerMetric,
  reportsTraffic,
  snapshotFromSamples,
  statsFromSnapshots,
  withMetrics,
  type MetricsSnapshot,
} from '@rabbit-ui/core/metrics/broker-metrics';
import type { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus-client';
import { parsePrometheusText } from '@rabbit-ui/core/metrics/prometheus-text';
import type { Topology } from '@rabbit-ui/core/topology/model';

/** Puts stats from a Prometheus source onto the management API's topology, once per tick. */
export interface StatsReader {
  /** Why the last reading failed; `undefined` while it works. */
  readonly problem: string | undefined;
  /** Whether the last reading had rates. */
  readonly hasRates: boolean;
  apply(topology: Topology): Promise<Topology>;
}

/**
 * Graph stats of one (connection, vhost) from `rabbitmq_prometheus` (docs/topology.md#prometheus).
 * Keeps the previous reading: rates are counter increases between two of them.
 */
export class PrometheusStats implements StatsReader {
  private previous: MetricsSnapshot | undefined;
  private failure: string | undefined;
  private traffic = false;

  constructor(
    private readonly clients: readonly PrometheusClient[],
    private readonly vhost: string,
  ) {}

  /** Why the last reading failed; `undefined` while it works. */
  get problem(): string | undefined {
    return this.failure;
  }

  /** Whether the rates come from here: every node of the last reading runs RabbitMQ 4.0+. */
  get hasRates(): boolean {
    return this.failure === undefined && this.traffic;
  }

  /**
   * The topology with stats from every node's endpoint. When one of them fails the topology is
   * returned as the management API reported it – a partial reading would show part of a
   * cluster's traffic as the whole – and the next reading starts over.
   */
  async apply(topology: Topology): Promise<Topology> {
    let texts: string[];
    try {
      texts = await Promise.all(this.clients.map((client) => client.detailed(this.vhost)));
    } catch (error) {
      this.failure = error instanceof Error ? error.message : String(error);
      this.previous = undefined;
      return topology;
    }
    this.failure = undefined;
    const readings = texts.map((text) => parsePrometheusText(text, isBrokerMetric));
    this.traffic = readings.every(reportsTraffic);
    const current = snapshotFromSamples(readings.flat(), this.vhost, Date.now());
    // Without traffic counters the readings give counts only; the management rates stay.
    const previous = this.traffic ? this.previous : undefined;
    this.previous = current;
    const stats = statsFromSnapshots(previous, current);
    return { ...topology, nodes: withMetrics(topology.nodes, stats, previous !== undefined) };
  }
}
