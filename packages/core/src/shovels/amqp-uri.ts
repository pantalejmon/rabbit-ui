/**
 * AMQP URIs as RabbitMQ (and shovels) understand them.
 *
 *   amqp[s]://[user[:password]@]host[:port][/vhost][?param=value&…]
 *
 * Gotchas this module exists for:
 * - the vhost is ONE percent-encoded path segment: the default vhost `/` is `%2F`;
 * - `amqp://host` (no path) means the default vhost, but `amqp://host/` means a
 *   vhost with an EMPTY name – a classic misconfiguration;
 * - `amqp://` / `amqp:///vhost` without a host is a direct connection to the
 *   broker node running the shovel;
 * - TLS options are query parameters and their file paths refer to the broker
 *   node's filesystem, not to the machine where the URI is typed.
 */

export type AmqpScheme = 'amqp' | 'amqps';

export interface AmqpUriParts {
  scheme: AmqpScheme;
  /** Empty = direct connection to the local broker node. */
  host: string;
  port?: number | undefined;
  /** `undefined` = default vhost (`/`). `''` = a vhost with an empty name. */
  vhost?: string | undefined;
  username?: string | undefined;
  password?: string | undefined;
  /** Query parameters in order (heartbeat, connection_timeout, cacertfile, verify…). */
  params: Array<[string, string]>;
}

export const DEFAULT_PORTS: Record<AmqpScheme, number> = { amqp: 5672, amqps: 5671 };

/** Query parameters RabbitMQ's AMQP client understands, with a short explanation. */
export const KNOWN_URI_PARAMS: Record<string, string> = {
  heartbeat: 'Heartbeat timeout in seconds',
  connection_timeout: 'TCP connection timeout in milliseconds',
  channel_max: 'Maximum number of channels',
  frame_max: 'Maximum frame size in bytes',
  auth_mechanism: 'SASL mechanism, e.g. external for certificate auth',
  cacertfile: 'CA bundle (path on the broker node)',
  certfile: 'Client certificate (path on the broker node)',
  keyfile: 'Client key (path on the broker node)',
  verify: 'verify_peer or verify_none',
  server_name_indication: 'TLS SNI host name, or disable',
  fail_if_no_peer_cert: 'true / false',
  depth: 'Certificate chain verification depth',
  password: 'Key file password',
};

export class AmqpUriError extends Error {
  override readonly name = 'AmqpUriError';
}

function decode(encoded: string, what: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    throw new AmqpUriError(`Invalid percent-encoding in ${what}`);
  }
}

export function parseAmqpUri(uri: string): AmqpUriParts {
  const match = /^(amqps?):\/\/(?:([^@/?#]*)@)?([^/?#]*)(\/[^?#]*)?(?:\?([^#]*))?$/i.exec(
    uri.trim(),
  );
  if (!match) {
    throw new AmqpUriError('Not an AMQP URI – expected amqp://host[:port][/vhost]');
  }
  const [, scheme, userinfo, hostport, path, query] = match;

  let username: string | undefined;
  let password: string | undefined;
  if (userinfo !== undefined) {
    const separator = userinfo.indexOf(':');
    username = decode(separator < 0 ? userinfo : userinfo.slice(0, separator), 'username');
    password = separator < 0 ? undefined : decode(userinfo.slice(separator + 1), 'password');
  }

  let host = hostport ?? '';
  let port: number | undefined;
  const hp = /^(\[[^\]]+\]|[^:]*)(?::(\d*))?$/.exec(host);
  if (!hp) {
    throw new AmqpUriError('Invalid host');
  }
  host = decode(hp[1]!, 'host');
  if (hp[2]) {
    port = Number(hp[2]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new AmqpUriError('Port must be 1–65535');
    }
  }

  let vhost: string | undefined;
  if (path !== undefined) {
    const segment = path.slice(1);
    if (segment.includes('/')) {
      throw new AmqpUriError('The vhost must be a single path segment – encode "/" as %2F');
    }
    vhost = decode(segment, 'vhost');
  }

  const params: Array<[string, string]> = [];
  if (query) {
    for (const pair of query.split('&')) {
      if (!pair) {
        continue;
      }
      const separator = pair.indexOf('=');
      params.push([
        decode(separator < 0 ? pair : pair.slice(0, separator), 'parameter'),
        decode(separator < 0 ? '' : pair.slice(separator + 1), 'parameter'),
      ]);
    }
  }

  return {
    scheme: scheme!.toLowerCase() as AmqpScheme,
    host,
    port,
    vhost,
    username,
    password,
    params,
  };
}

/** `!'()*` are RFC 3986 sub-delimiters, valid unencoded – keeps `***` readable. */
const enc = encodeURIComponent;

export function buildAmqpUri(uri: AmqpUriParts): string {
  let out = `${uri.scheme}://`;
  if (uri.username !== undefined && uri.username !== '') {
    out += enc(uri.username);
    if (uri.password !== undefined) {
      out += `:${enc(uri.password)}`;
    }
    out += '@';
  }
  out += uri.host.includes(':') && !uri.host.startsWith('[') ? `[${uri.host}]` : uri.host;
  if (uri.port !== undefined) {
    out += `:${uri.port}`;
  }
  if (uri.vhost !== undefined) {
    out += `/${enc(uri.vhost)}`;
  }
  const query = uri.params
    .filter(([name]) => name)
    .map(([key, value]) => `${enc(key)}=${enc(value)}`)
    .join('&');
  if (query) {
    out += `?${query}`;
  }
  return out;
}

export const MASK = '***';

/** Replaces the password with `***`. Leaves unparseable input untouched but masks `:secret@`. */
export function redactAmqpUri(uri: string): string {
  try {
    const amqpUriParts = parseAmqpUri(uri);
    return amqpUriParts.password === undefined
      ? uri
      : buildAmqpUri({ ...amqpUriParts, password: MASK });
  } catch {
    return uri.replace(/(:\/\/[^:@/]*:)[^@/]*@/, `$1${MASK}@`);
  }
}

/** Copy of a parameter value with the password of every URI in `keys` replaced by `***`. */
export function redactUriFields<TValue extends Record<string, unknown>>(
  value: TValue,
  keys: readonly string[],
): TValue {
  const out: Record<string, unknown> = { ...value };
  for (const key of keys) {
    const uri = value[key];
    if (typeof uri === 'string') {
      out[key] = redactAmqpUri(uri);
    } else if (Array.isArray(uri)) {
      out[key] = uri.map((item) => redactAmqpUri(String(item)));
    }
  }
  return out as TValue;
}

export function isLocalUri(uri: AmqpUriParts): boolean {
  return uri.host === '';
}

/** The vhost the URI connects to, resolving "no path" to the default vhost. */
export function effectiveVhost(uri: AmqpUriParts): string {
  return uri.vhost === undefined ? '/' : uri.vhost;
}

export interface UriWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}

/** Static checks that catch the usual shovel URI mistakes before the broker does. */
export function checkAmqpUri(uri: string): UriWarning[] {
  let amqpUriParts: AmqpUriParts;
  try {
    amqpUriParts = parseAmqpUri(uri);
  } catch (error) {
    return [{ severity: 'error', message: (error as Error).message }];
  }
  const out: UriWarning[] = [];
  if (amqpUriParts.vhost === '') {
    out.push({
      severity: 'warning',
      message:
        'The URI ends with "/" – that selects a vhost with an EMPTY name. For the default vhost remove the slash or use %2F.',
    });
  }
  if (isLocalUri(amqpUriParts)) {
    if (amqpUriParts.username || amqpUriParts.password) {
      out.push({
        severity: 'info',
        message: 'Credentials are ignored for direct (local) connections.',
      });
    }
    if (amqpUriParts.scheme === 'amqps') {
      out.push({
        severity: 'warning',
        message: 'amqps:// without a host – direct local connections do not use TLS.',
      });
    }
  } else {
    if (!amqpUriParts.username) {
      out.push({
        severity: 'warning',
        message:
          'No credentials – the broker will try guest/guest, which only works from localhost by default.',
      });
    }
    if (amqpUriParts.scheme === 'amqp' && amqpUriParts.port === 5671) {
      out.push({
        severity: 'warning',
        message: 'Port 5671 is the usual TLS port – did you mean amqps://?',
      });
    }
    if (amqpUriParts.scheme === 'amqps' && amqpUriParts.port === 5672) {
      out.push({
        severity: 'warning',
        message: 'Port 5672 is the usual plain AMQP port – amqps:// will fail the TLS handshake.',
      });
    }
  }
  const tlsParams = amqpUriParts.params.filter(([name]) =>
    ['cacertfile', 'certfile', 'keyfile', 'verify', 'server_name_indication'].includes(name),
  );
  if (amqpUriParts.scheme === 'amqp' && tlsParams.length > 0) {
    out.push({
      severity: 'warning',
      message: 'TLS parameters have no effect with amqp:// – use amqps://.',
    });
  }
  if (amqpUriParts.scheme === 'amqps' && !amqpUriParts.params.some(([name]) => name === 'verify')) {
    out.push({
      severity: 'info',
      message:
        'No "verify" parameter – the default depends on the RabbitMQ / Erlang version. Set verify=verify_peer (with cacertfile) or verify_none explicitly.',
    });
  }
  if (tlsParams.some(([name]) => name.endsWith('file'))) {
    out.push({
      severity: 'info',
      message: 'Certificate paths refer to the filesystem of the broker node running the shovel.',
    });
  }
  for (const [key] of amqpUriParts.params) {
    if (!(key in KNOWN_URI_PARAMS)) {
      out.push({ severity: 'warning', message: `Unknown URI parameter "${key}"` });
    }
  }
  return out;
}
