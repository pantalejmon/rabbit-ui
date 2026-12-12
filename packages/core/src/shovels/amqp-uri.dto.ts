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

export interface UriWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}
