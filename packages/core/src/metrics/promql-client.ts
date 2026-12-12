import { authHeaders, type FetchLike, type ManagementAuth } from '../management/client.js';
import { findErrorCode } from '../management/errors.js';
import { PrometheusError } from './prometheus-error.js';
import type { Sample } from './prometheus-text.js';
import { BYTES_PER_MB, readLimited } from './read-limited.js';

/** Bigger answers are refused – the queries ask for one vhost, aggregated per object. */
const MAX_RESPONSE_BYTES = 32 * BYTES_PER_MB;
const DEFAULT_TIMEOUT_MS = 10_000;
const QUERY_PATH = '/api/v1/query';
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
/** Prometheus answers a query it cannot run with 400 or 422 and says why in `error`. */
const HTTP_BAD_DATA = 400;
const HTTP_UNPROCESSABLE = 422;

export interface PromqlClientOptions {
  /** The server's base URL, e.g. `https://prometheus.example:9090` – a path prefix is kept. */
  url: string;
  auth: ManagementAuth;
  timeoutMs?: number;
  /** Custom TLS agent, tests. Defaults to global fetch. */
  fetch?: FetchLike;
}

interface VectorResult {
  metric: Record<string, string>;
  value: [number, string];
}

/** The answer of `/api/v1/query`, checked here – the server is outside rabbit-ui. */
function isVectorAnswer(
  body: unknown,
): body is { status: 'success'; data: { resultType: 'vector'; result: VectorResult[] } } {
  const payload = body as {
    status?: unknown;
    data?: { resultType?: unknown; result?: unknown };
  } | null;
  return (
    payload?.status === 'success' &&
    payload.data?.resultType === 'vector' &&
    Array.isArray(payload.data.result) &&
    payload.data.result.every(
      (result: Partial<VectorResult> | null) =>
        typeof result?.metric === 'object' &&
        result.metric !== null &&
        Array.isArray(result.value) &&
        typeof result.value[1] === 'string',
    )
  );
}

function errorText(body: unknown): string | undefined {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' ? error : undefined;
}

/**
 * Runs instant PromQL queries against a Prometheus server (or a compatible one: Thanos, Mimir,
 * VictoriaMetrics) – docs/topology.md#prometheus-server.
 */
export class PromqlClient {
  readonly baseUrl: string;
  private readonly auth: ManagementAuth;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: PromqlClientOptions) {
    this.baseUrl = options.url.replace(/\/+$/, '');
    this.auth = options.auth;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /** The series of an instant query, now; a series' name is empty once a function dropped it. */
  async query(expr: string, signal?: AbortSignal): Promise<Sample[]> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    let res: Response;
    try {
      // POST: the queries name every metric they read and would make a long URL
      res = await this.fetchImpl(`${this.baseUrl}${QUERY_PATH}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded',
          ...authHeaders(this.auth),
        },
        body: new URLSearchParams({ query: expr }).toString(),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      throw new PrometheusError(
        timeout.aborted
          ? `No answer from ${this.baseUrl} within ${this.timeoutMs} ms`
          : `Cannot reach ${this.baseUrl} (${findErrorCode(error) ?? String(error)})`,
        { cause: error },
      );
    }
    if (res.status === HTTP_UNAUTHORIZED || res.status === HTTP_FORBIDDEN) {
      throw new PrometheusError(
        `${this.baseUrl} refused the ${this.auth.type === 'none' ? 'request – does it need credentials?' : 'credentials'} (${res.status})`,
      );
    }
    const text = await readLimited(res, MAX_RESPONSE_BYTES);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new PrometheusError(
        `${this.baseUrl}${QUERY_PATH} answered ${res.status} without JSON – is it a Prometheus server?`,
      );
    }
    if (res.status === HTTP_BAD_DATA || res.status === HTTP_UNPROCESSABLE) {
      throw new PrometheusError(
        `${this.baseUrl} could not run the query: ${errorText(body) ?? res.status}`,
      );
    }
    if (!res.ok || !isVectorAnswer(body)) {
      throw new PrometheusError(
        `${this.baseUrl}${QUERY_PATH} answered ${res.status}${errorText(body) ? `: ${errorText(body)}` : ''} – is it a Prometheus server?`,
      );
    }
    return body.data.result.map(({ metric, value }) => {
      const { __name__: name = '', ...labels } = metric;
      return { name, labels, value: Number(value[1]) };
    });
  }
}
