import type { PromqlClient } from '@rabbit-ui/core/metrics/promql.client';
import { promqlQueries, statsFromPromql } from '@rabbit-ui/core/metrics/promql-stats.logic';
import { withMetrics } from '@rabbit-ui/core/metrics/broker-metrics.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { StatsReader } from './stats-reader.dto.js';

/**
 * Graph stats of one (connection, vhost) from a Prometheus server that scrapes the cluster
 * (docs/topology.md#prometheus-server). Rates come from `rate()`, so they are there from the
 * first reading.
 */
export class PromqlStats implements StatsReader {
  private failure: string | undefined;
  private traffic = false;

  constructor(
    private readonly client: PromqlClient,
    private readonly selector: string,
    private readonly vhost: string,
  ) {}

  get problem(): string | undefined {
    return this.failure;
  }

  get hasRates(): boolean {
    return this.failure === undefined && this.traffic;
  }

  /** The topology with the server's stats; as the management API reported it when a query fails. */
  async apply(topology: Topology): Promise<Topology> {
    const queries = promqlQueries(this.selector, this.vhost);
    let answers;
    try {
      const [counts, rates, versions] = await Promise.all([
        this.client.query(queries.counts),
        this.client.query(queries.rates),
        this.client.query(queries.versions),
      ]);
      answers = { counts, rates, versions };
    } catch (error) {
      this.failure = error instanceof Error ? error.message : String(error);
      return topology;
    }
    this.failure = undefined;
    const { stats, traffic } = statsFromPromql(answers, this.vhost);
    this.traffic = traffic;
    return { ...topology, nodes: withMetrics(topology.nodes, stats, traffic) };
  }
}
