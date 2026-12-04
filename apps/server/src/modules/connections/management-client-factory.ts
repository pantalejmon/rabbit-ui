import { readFileSync } from 'node:fs';
import {
  ManagementClient,
  type FetchLike,
  type ManagementAuth,
} from '@rabbit-ui/core/management/client';
import { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus-client';
import { Agent, fetch as undiciFetch } from 'undici';
import type { ConnectionConfig } from '../../platform/config/config.js';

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
): ManagementClient {
  return new ManagementClient({
    url: c.managementUrl,
    auth: authOf(c),
    fetch: tlsFetch(c),
    ...(c.timeoutMs ? { timeoutMs: c.timeoutMs } : {}),
    ...overrides,
  });
}

/**
 * One client per `rabbitmq_prometheus` listener of the connection. They share its TLS settings:
 * the listeners belong to the same broker. No credentials are sent – the plugin has none by
 * default, and the broker password must not travel to a URL it was not given for.
 */
export function createPrometheusClients(c: ConnectionConfig): PrometheusClient[] {
  const fetch = tlsFetch(c);
  return (c.prometheusUrls ?? []).map(
    (url) =>
      new PrometheusClient({
        url,
        ...(fetch && { fetch }),
        ...(c.timeoutMs ? { timeoutMs: c.timeoutMs } : {}),
      }),
  );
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
