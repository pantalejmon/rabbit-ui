import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import type { FetchLike, ManagementAuth } from '@rabbit-ui/core/management/client.dto';
import { PrometheusClient } from '@rabbit-ui/core/metrics/prometheus.client';
import { PromqlClient } from '@rabbit-ui/core/metrics/promql.client';
import type { RequestLogEntry } from '@rabbit-ui/core/platform/requests-contract.dto';
import { readFileSync } from 'node:fs';
import { Agent, fetch as undiciFetch } from 'undici';
import type { ConnectionConfig } from '../../platform/config/config.dto.js';
import { stripUndefined } from '../../platform/object.util.js';
import { observedFetch } from '../../platform/observed-fetch.util.js';
import type { RequestLog } from '../../platform/request.log.js';
import type { PrometheusSource } from './connection-client.dto.js';

/**
 * Makes the HTTP clients a connection needs – the Management API and, when configured,
 * Prometheus – with the connection's TLS settings, and records their calls in the requests log
 * when the server keeps one (docs/navigation.md#requests).
 */
export class ConnectionClientFactory {
  constructor(private readonly requestLog: RequestLog | undefined) {}

  /** `brokerUser`: whose broker login the client uses, so the requests log shows it to them. */
  management(
    connection: ConnectionConfig,
    options: { brokerUser?: string | undefined; retries?: number; timeoutMs?: number } = {},
  ): ManagementClient {
    const { brokerUser, ...overrides } = options;
    const fetch = this.observed(connection.id, 'management', brokerUser, tlsFetch(connection));
    return new ManagementClient({
      url: connection.managementUrl,
      auth: authOf(connection),
      ...(fetch && { fetch }),
      ...(connection.timeoutMs ? { timeoutMs: connection.timeoutMs } : {}),
      ...overrides,
    });
  }

  /** Where the connection's graph stats come from besides the Management API (docs/topology.md#prometheus). */
  prometheus(connection: ConnectionConfig): PrometheusSource {
    const server = connection.prometheusServer;
    if (server) {
      // Another service: its own credentials only, and the system's trusted certificates (plus
      // NODE_EXTRA_CA_CERTS) rather than the broker's TLS settings.
      const fetch = this.observed(connection.id, 'prometheus', undefined, undefined);
      const client = new PromqlClient({
        ...(fetch && { fetch }),
        url: server.url,
        auth: server.token
          ? { type: 'bearer', token: server.token }
          : server.username
            ? { type: 'basic', username: server.username, password: server.password ?? '' }
            : { type: 'none' },
        ...(connection.timeoutMs ? { timeoutMs: connection.timeoutMs } : {}),
      });
      return { kind: 'server', client, selector: server.selector };
    }
    if (!connection.prometheusUrls?.length) {
      return { kind: 'none' };
    }
    // One client per rabbitmq_prometheus listener, sharing the connection's TLS settings – they
    // belong to the same broker. No credentials: the plugin has none by default, and the broker
    // password must not travel to a URL it was not given for.
    const fetch = this.observed(connection.id, 'prometheus', undefined, tlsFetch(connection));
    const clients = connection.prometheusUrls.map(
      (url) =>
        new PrometheusClient({
          url,
          ...(fetch && { fetch }),
          ...(connection.timeoutMs ? { timeoutMs: connection.timeoutMs } : {}),
        }),
    );
    return { kind: 'nodes', clients };
  }

  /** `base` reporting its calls to the requests log, when there is one. */
  private observed(
    connectionId: string,
    service: RequestLogEntry['service'],
    brokerUser: string | undefined,
    base: FetchLike | undefined,
  ): FetchLike | undefined {
    const log = this.requestLog;
    return log
      ? observedFetch(base, (call) => log.record(connectionId, service, call, brokerUser))
      : base;
  }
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

/** A fetch with the connection's CA, client certificate and verification setting, if it has any. */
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
