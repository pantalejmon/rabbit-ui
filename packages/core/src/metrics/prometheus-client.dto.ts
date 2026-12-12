import type { FetchLike } from '../management/client.dto.js';

export interface PrometheusClientOptions {
  /** The node's `rabbitmq_prometheus` listener, e.g. `http://rabbit-1:15692`. */
  url: string;
  timeoutMs?: number;
  /** Custom TLS agent, tests. Defaults to global fetch. */
  fetch?: FetchLike;
}
