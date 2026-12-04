import type { FetchLike } from '../management/client.js';
import { findErrorCode } from '../management/errors.js';
import { DETAILED_FAMILIES } from './broker-metrics.js';

const BYTES_PER_MB = 1024 * 1024;
/** Bigger answers are refused: about 100 000 queues' worth of the families requested. */
const MAX_RESPONSE_BYTES = 64 * BYTES_PER_MB;
const DEFAULT_TIMEOUT_MS = 10_000;
const DETAILED_PATH = '/metrics/detailed';
const HTTP_NOT_FOUND = 404;
const HTTP_NOT_ACCEPTABLE = 406;

export interface PrometheusClientOptions {
  /** The node's `rabbitmq_prometheus` listener, e.g. `http://rabbit-1:15692`. */
  url: string;
  timeoutMs?: number;
  /** Custom TLS agent, tests. Defaults to global fetch. */
  fetch?: FetchLike;
}

/** The endpoint could not be read; `message` says why, for the person who configured it. */
export class PrometheusError extends Error {
  override readonly name = 'PrometheusError';
}

async function readLimited(res: Response, limit: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new PrometheusError(`The metrics are larger than ${limit / BYTES_PER_MB} MB`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Reads one node's `rabbitmq_prometheus` endpoint (docs/topology.md#prometheus). The plugin
 * reports the queues and channels of its own node only, so a cluster needs one client per node.
 */
export class PrometheusClient {
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: PrometheusClientOptions) {
    this.baseUrl = options.url.replace(/\/+$/, '').replace(/\/metrics(\/.*)?$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /** Per-object metrics of one vhost, in the text format. */
  async detailed(vhost: string, signal?: AbortSignal): Promise<string> {
    const query = new URLSearchParams({ vhost });
    for (const family of DETAILED_FAMILIES) {
      query.append('family', family);
    }
    const url = `${this.baseUrl}${DETAILED_PATH}?${query}`;
    const timeout = AbortSignal.timeout(this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: 'GET',
        headers: { accept: 'text/plain' },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (e) {
      throw new PrometheusError(
        timeout.aborted
          ? `No answer from ${this.baseUrl} within ${this.timeoutMs} ms`
          : `Cannot reach ${this.baseUrl} (${findErrorCode(e) ?? String(e)})`,
        { cause: e },
      );
    }
    // The management listener, a common mix-up, answers 406 to a text Accept header.
    if (res.status === HTTP_NOT_FOUND || res.status === HTTP_NOT_ACCEPTABLE) {
      throw new PrometheusError(
        `${this.baseUrl} has no ${DETAILED_PATH} – is it a rabbitmq_prometheus listener (usually port 15692) of RabbitMQ 3.10 or later?`,
      );
    }
    if (!res.ok) {
      throw new PrometheusError(`${this.baseUrl}${DETAILED_PATH} answered ${res.status}`);
    }
    return readLimited(res, MAX_RESPONSE_BYTES);
  }
}
