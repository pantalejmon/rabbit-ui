import { connect, type Channel, type ChannelModel, type ConfirmChannel } from 'amqplib';
import type { AmqpSessionOptions } from './amqp-session.dto.js';

/**
 * One AMQP connection rabbit-ui opens for a single job (moving messages, reading a stream, a
 * live tail, a connectivity check). It names itself to the broker, connects with a timeout,
 * and keeps amqplib's 'error' events – emitted besides the rejected call, and fatal to the
 * process without a listener – from crashing the server. Closing never throws: a connection
 * that is already gone has nothing left to clean up.
 */
export class AmqpSession {
  private constructor(private readonly model: ChannelModel) {}

  static async open(url: string, options: AmqpSessionOptions): Promise<AmqpSession> {
    const model = await connect(url, {
      clientProperties: { connection_name: options.connectionName },
      timeout: options.timeoutMs,
      ...(options.tls && options.tls),
    });
    model.on('error', () => undefined);
    return new AmqpSession(model);
  }

  /** Opens a session for `work` and closes it afterwards, whatever `work` does. */
  static async use<TResult>(
    url: string,
    options: AmqpSessionOptions,
    work: (session: AmqpSession) => Promise<TResult>,
  ): Promise<TResult> {
    const session = await AmqpSession.open(url, options);
    try {
      return await work(session);
    } finally {
      await session.close();
    }
  }

  /** A channel whose errors surface as rejected calls, not as unhandled events. */
  async channel(): Promise<Channel> {
    const channel = await this.model.createChannel();
    channel.on('error', () => undefined);
    return channel;
  }

  /** A channel with publisher confirms, errors handled as in `channel`. */
  async confirmChannel(): Promise<ConfirmChannel> {
    const channel = await this.model.createConfirmChannel();
    channel.on('error', () => undefined);
    return channel;
  }

  /** Runs `listener` when the broker or the network closes the connection. */
  onClose(listener: () => void): void {
    this.model.on('close', listener);
  }

  async close(): Promise<void> {
    await this.model.close().catch(() => undefined);
  }
}
