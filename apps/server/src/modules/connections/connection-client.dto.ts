import type { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus.client';
import type { PromqlClient } from '@rabbit-ui/core/metrics/promql.client';

/** Where a connection's graph stats come from besides the management API (docs/topology.md#prometheus). */
export type PrometheusSource =
  | { kind: 'none' }
  | { kind: 'nodes'; clients: PrometheusClient[] }
  | { kind: 'server'; client: PromqlClient; selector: string };
