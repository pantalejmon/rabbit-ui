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

function authOf(connection: ConnectionConfig): ManagementAuth {
  if (connection.token) {
    return { type: 'bearer', token: connection.token };
  }
  if (connection.username) {
    return { type: 'basic', username: connection.username, password: connection.password ?? '' };
  }
  return { type: 'none' };
}

export function createClient(
  connection: ConnectionConfig,
  overrides: { retries?: number; timeoutMs?: number } = {},
  observe?: CallObserver,
): ManagementClient {
  const fetch = fetchFor(tlsFetch(connection), observe);
  return new ManagementClient({
    url: connection.managementUrl,
    auth: authOf(connection),
    ...(fetch && { fetch }),
    ...(connection.timeoutMs ? { timeoutMs: connection.timeoutMs } : {}),
    ...overrides,
  });
}

/** Where a connection's graph stats come from besides the management API (docs/topology.md#prometheus). */
export type PrometheusSource =
  | { kind: 'none' }
  | { kind: 'nodes'; clients: PrometheusClient[] }
  | { kind: 'server'; client: PromqlClient; selector: string };

export function createPrometheusSource(
  connection: ConnectionConfig,
  observe?: CallObserver,
): PrometheusSource {
  if (connection.prometheusServer) {
    return {
      kind: 'server',
      client: createPromqlClient(connection.prometheusServer, connection.timeoutMs, observe),
      selector: connection.prometheusServer.selector,
    };
  }
  return connection.prometheusUrls?.length
    ? { kind: 'nodes', clients: createPrometheusClients(connection, observe) }
    : { kind: 'none' };
}

/**
 * One client per `rabbitmq_prometheus` listener of the connection. They share its TLS settings:
 * the listeners belong to the same broker. No credentials are sent – the plugin has none by
 * default, and the broker password must not travel to a URL it was not given for.
 */
function createPrometheusClients(
  connection: ConnectionConfig,
  observe?: CallObserver,
): PrometheusClient[] {
  const fetch = fetchFor(tlsFetch(connection), observe);
  return (connection.prometheusUrls ?? []).map(
    (url) =>
      new PrometheusClient({
        url,
        ...(fetch && { fetch }),
        ...(connection.timeoutMs ? { timeoutMs: connection.timeoutMs } : {}),
      }),
  );
}

/**
 * The Prometheus server is another service: it gets its own credentials only, and the system's
 * trusted certificates (plus `NODE_EXTRA_CA_CERTS`) rather than the broker's TLS settings.
 */
function createPromqlClient(
  prometheusServer: PrometheusServerConfig,
  timeoutMs?: number,
  observe?: CallObserver,
): PromqlClient {
  const fetch = fetchFor(undefined, observe);
  return new PromqlClient({
    ...(fetch && { fetch }),
    url: prometheusServer.url,
    auth: prometheusServer.token
      ? { type: 'bearer', token: prometheusServer.token }
      : prometheusServer.username
        ? {
            type: 'basic',
            username: prometheusServer.username,
            password: prometheusServer.password ?? '',
          }
        : { type: 'none' },
    ...(timeoutMs ? { timeoutMs } : {}),
  });
}

function tlsFetch(connection: ConnectionConfig): FetchLike | undefined {
  const tls = connection.tls;
  if (!tls || (!tls.caFile && !tls.certFile && !tls.insecureSkipVerify)) {
    return undefined;
  }
  const read = (file?: string) => (file ? readFileSync(file) : undefined);
  const dispatcher = new Agent({
    connect: stripUndefined({
      ca: read(tls.caFile),
      cert: read(tls.certFile),
      key: read(tls.keyFile),
      rejectUnauthorized: !tls.insecureSkipVerify,
    }),
  });
  return (input, init) =>
    undiciFetch(input, { ...(init as object), dispatcher }) as unknown as Promise<Response>;
}

function stripUndefined<TObject extends object>(object: TObject): TObject {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  ) as TObject;
}
