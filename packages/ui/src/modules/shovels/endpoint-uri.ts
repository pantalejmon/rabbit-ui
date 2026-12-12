import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { buildAmqpUri, isLocalUri, parseAmqpUri } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import type { AmqpUriParts } from '@rabbit-ui/core/shovels/amqp-uri.dto';

/** How an endpoint's broker is chosen in the editor. */
export type BrokerMode = 'local' | 'connection' | 'custom';

const AMQP_PORT = 5672;
const AMQPS_PORT = 5671;

export const defaultPort = (scheme: AmqpUriParts['scheme']): number =>
  scheme === 'amqps' ? AMQPS_PORT : AMQP_PORT;

export const CUSTOM_URI_TEMPLATE = 'amqp://user:password@host:5672/%2F';

export function safeParse(uri: string): AmqpUriParts | undefined {
  try {
    return parseAmqpUri(uri);
  } catch {
    // an unfinished URI while typing – the validation shows the error
    return undefined;
  }
}

export function brokerModeOf(uri: string, connections: readonly ConnectionSummary[]): BrokerMode {
  const parts = safeParse(uri);
  if (!parts) {
    return 'custom';
  }
  if (isLocalUri(parts)) {
    return 'local';
  }
  return connectionForUri(uri, connections) ? 'connection' : 'custom';
}

/** Saved connection whose AMQP URL points at the same host and port. */
export function connectionForUri(
  uri: string,
  connections: readonly ConnectionSummary[],
): ConnectionSummary | undefined {
  const parts = safeParse(uri);
  if (!parts || isLocalUri(parts)) {
    return undefined;
  }
  const port = parts.port ?? defaultPort(parts.scheme);
  return connections.find((connection) => {
    const saved = connection.amqpUrl ? safeParse(connection.amqpUrl) : undefined;
    return (
      !!saved &&
      saved.host.toLowerCase() === parts.host.toLowerCase() &&
      (saved.port ?? defaultPort(saved.scheme)) === port
    );
  });
}

/** URI pointing at a saved connection – the password stays `***` and the server fills it in. */
export function uriForConnection(connection: ConnectionSummary, vhost: string): string {
  const base = parseAmqpUri(connection.amqpUrl ?? '');
  const username =
    base.username ?? (connection.auth.type === 'basic' ? connection.auth.username : undefined);
  return buildAmqpUri({
    ...base,
    username,
    password: username ? (base.password ?? '***') : undefined,
    vhost: vhost === '/' ? undefined : vhost,
  });
}

/** `amqp:///vhost` – the broker the shovel runs on. */
export function localUri(vhost: string): string {
  return buildAmqpUri({
    scheme: 'amqp',
    host: '',
    vhost: vhost === '/' ? undefined : vhost,
    params: [],
  });
}
