import { readFileSync } from 'node:fs';
import {
  ManagementClient,
  type FetchLike,
  type ManagementAuth,
} from '@rabbit-ui/core/management/client';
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
