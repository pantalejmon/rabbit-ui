export interface AmqpSessionOptions {
  /** Shown as the connection's name in the broker's connection list. */
  connectionName: string;
  timeoutMs: number;
  /** Socket options for `amqps:` – certificates, servername, verification. */
  tls?: Record<string, unknown> | undefined;
}
