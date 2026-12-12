export type ManagementAuth =
  | { type: 'basic'; username: string; password: string }
  /** OAuth 2 access token for brokers using `rabbitmq_auth_backend_oauth2`. */
  | { type: 'bearer'; token: string }
  | { type: 'none' };

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface ManagementClientOptions {
  /** e.g. `http://localhost:15672` – `/api` is appended when missing. */
  url: string;
  auth: ManagementAuth;
  /** Per-request timeout. Default 15 s. */
  timeoutMs?: number;
  /** Retries for idempotent requests on network/timeout/5xx errors. Default 2. */
  retries?: number;
  /** Inject a fetch implementation (custom TLS agent, tests). Defaults to global fetch. */
  fetch?: FetchLike;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | readonly string[] | undefined>;
  body?: unknown;
  signal?: AbortSignal;
  /** Overrides the client default. */
  timeoutMs?: number;
}

/** Options shared by list endpoints that support stats/columns reduction. */
export interface ListOptions {
  /** Only return these fields – greatly reduces payload on large brokers. */
  columns?: readonly string[];
  /** Skip message/rate statistics (topology-only requests). */
  disableStats?: boolean;
  signal?: AbortSignal;
}

export interface PageOptions extends ListOptions {
  page: number;
  pageSize?: number;
  /** Server-side name filter. */
  name?: string;
  useRegex?: boolean;
}
