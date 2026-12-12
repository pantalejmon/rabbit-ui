import type { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus-client';
import type { PromqlClient } from '@rabbit-ui/core/metrics/promql-client';
import type { ObservedCall } from '../../platform/request-log.dto.js';

/** Told about every HTTP call a client makes – the requests log (docs/navigation.md#requests). */
export type CallObserver = (call: ObservedCall) => void;

/** Where a connection's graph stats come from besides the management API (docs/topology.md#prometheus). */
export type PrometheusSource =
  | { kind: 'none' }
  | { kind: 'nodes'; clients: PrometheusClient[] }
  | { kind: 'server'; client: PromqlClient; selector: string };
