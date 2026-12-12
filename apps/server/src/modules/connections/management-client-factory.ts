import { readFileSync } from 'node:fs';
import {
  ManagementClient,
  type FetchLike,
  type ManagementAuth,
} from '@rabbit-ui/core/management/client';
import { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus-client';
import { PromqlClient } from '@rabbit-ui/core/metrics/promql-client';
import { Agent, fetch as undiciFetch } from 'undici';
import type { ConnectionConfig, PrometheusServerConfig } from '../../platform/config/config.js';
import { observedFetch, type ObservedCall } from '../../platform/request-log.js';

/** Told about every HTTP call a client makes – the requests log (docs/navigation.md#requests). */
export type CallObserver = (call: ObservedCall) => void;

/** The TLS-aware fetch, reporting its calls when there is an observer. */
function fetchFor(base: FetchLike | undefined, observe: CallObserver | undefined) {
  return observe ? observedFetch(base, observe) : base;
}

function authOf(c: ConnectionConfig): ManagementAuth {
  if (c.token) {
    return { type: 'bearer', token: c.token };
  }
  if (c.username) {
    return { type: 'basic', username: c.username, password: c.password ?? '' };
  }
  return { type: 'none' };
}

export function createClient(
  c: ConnectionConfig,
  overrides: { retries?: number; timeoutMs?: number } = {},
  observe?: CallObserver,
): ManagementClient {
  const fetch = fetchFor(tlsFetch(c), observe);
  return new ManagementClient({
    url: c.managementUrl,
    auth: authOf(c),
    ...(fetch && { fetch }),
    ...(c.timeoutMs ? { timeoutMs: c.timeoutMs } : {}),
    ...overrides,
  });
}

/** Where a connection's graph stats come from besides the management API (docs/topology.md#prometheus). */
export type PrometheusSource =
  | { kind: 'none' }
  | { kind: 'nodes'; clients: PrometheusClient[] }
  | { kind: 'server'; client: PromqlClient; selector: string };

export function createPrometheusSource(
  c: ConnectionConfig,
  observe?: CallObserver,
): PrometheusSource {
  if (c.prometheusServer) {
    return {
      kind: 'server',
      client: createPromqlClient(c.prometheusServer, c.timeoutMs, observe),
      selector: c.prometheusServer.selector,
    };
  }
  return c.prometheusUrls?.length
    ? { kind: 'nodes', clients: createPrometheusClients(c, observe) }
    : { kind: 'none' };
}

/**
 * One client per `rabbitmq_prometheus` listener of the connection. They share its TLS settings:
 * the listeners belong to the same broker. No credentials are sent – the plugin has none by
 * default, and the broker password must not travel to a URL it was not given for.
 */
function createPrometheusClients(c: ConnectionConfig, observe?: CallObserver): PrometheusClient[] {
  const fetch = fetchFor(tlsFetch(c), observe);
  return (c.prometheusUrls ?? []).map(
    (url) =>
      new PrometheusClient({
        url,
        ...(fetch && { fetch }),
        ...(c.timeoutMs ? { timeoutMs: c.timeoutMs } : {}),
      }),
  );
}

/**
 * The Prometheus server is another service: it gets its own credentials only, and the system's
 * trusted certificates (plus `NODE_EXTRA_CA_CERTS`) rather than the broker's TLS settings.
 */
function createPromqlClient(
  p: PrometheusServerConfig,
  timeoutMs?: number,
  observe?: CallObserver,
): PromqlClient {
  const fetch = fetchFor(undefined, observe);
  return new PromqlClient({
    ...(fetch && { fetch }),
    url: p.url,
    auth: p.token
      ? { type: 'bearer', token: p.token }
      : p.username
        ? { type: 'basic', username: p.username, password: p.password ?? '' }
        : { type: 'none' },
    ...(timeoutMs ? { timeoutMs } : {}),
  });
}

function tlsFetch(c: ConnectionConfig): FetchLike | undefined {
  const t = c.tls;
  if (!t || (!t.caFile && !t.certFile && !t.insecureSkipVerify)) {
    return undefined;
  }
  const read = (f?: string) => (f ? readFileSync(f) : undefined);
  const dispatcher = new Agent({
    connect: stripUndefined({
      ca: read(t.caFile),
      cert: read(t.certFile),
      key: read(t.keyFile),
      rejectUnauthorized: !t.insecureSkipVerify,
    }),
  });
  return (input, init) =>
    undiciFetch(input, { ...(init as object), dispatcher }) as unknown as Promise<Response>;
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
