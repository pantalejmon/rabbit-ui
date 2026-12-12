import type { FetchLike, ManagementAuth } from '../management/client.dto.js';

export interface PromqlClientOptions {
  /** The server's base URL, e.g. `https://prometheus.example:9090` – a path prefix is kept. */
  url: string;
  auth: ManagementAuth;
  timeoutMs?: number;
  /** Custom TLS agent, tests. Defaults to global fetch. */
  fetch?: FetchLike;
}
