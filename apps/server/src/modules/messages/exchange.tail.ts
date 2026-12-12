import type { Channel, ConsumeMessage } from 'amqplib';
import { AmqpSession } from '../../platform/amqp/amqp.session.js';
import { DEFAULT_PEEK_TRUNCATE_BYTES } from '@rabbit-ui/core/messages/contract.constants';
import type { TailBinding, TailEvent } from '@rabbit-ui/core/messages/tail.dto';
import { amqpError } from './amqp-error.logic.js';
import { toViewedMessage } from './amqp-delivery.logic.js';

const SESSION = { connectionName: 'rabbit-ui live tail', timeoutMs: 8_000 };
/** Most messages per second sent to the browser. */
const TAIL_MAX_RATE_PER_SECOND = 50;
/** Ready messages the tail queue keeps while the browser catches up; the oldest are dropped. */
const TAIL_QUEUE_MAX_LENGTH = 1_000;
const TAIL_TICK_MS = 200;
const MESSAGES_PER_TICK = (TAIL_MAX_RATE_PER_SECOND * TAIL_TICK_MS) / 1000;
/** Unacknowledged messages the broker hands out ahead; the rest waits in the capped queue. */
const TAIL_PREFETCH = 100;

interface TailTarget {
  vhost: string;
  exchange: string;
  binding: TailBinding;
}

/**
 * A temporary, exclusive, auto-delete queue bound to an exchange, consumed for as long
 * as someone watches. The rate limit works by acknowledging slowly: the broker keeps the
 * backlog in the queue, capped at TAIL_QUEUE_MAX_LENGTH (`drop-head`), so a busy exchange
 * never piles up in rabbit-ui. The queue disappears with the AMQP connection.
 */
export class ExchangeTail {
  private session: AmqpSession | undefined;
  private channel: Channel | undefined;
  private readonly pending: ConsumeMessage[] = [];
  private send: ((event: TailEvent) => void) | undefined;
  private timer: NodeJS.Timeout | undefined;
  private ended = false;
  queue = '';

  constructor(
    private readonly url: string,
    private readonly target: TailTarget,
    private readonly onEnd: () => void,
  ) {}

  /** Declares and binds the queue and starts consuming; messages wait until `pipe`. */
  async open(): Promise<void> {
    const action = `tail exchange "${this.target.exchange}"`;
    try {
      this.session = await AmqpSession.open(this.url, SESSION);
      this.session.onClose(() => void this.stop('The connection to the broker was closed.'));
      const channel = await this.session.channel();
      this.channel = channel;
      channel.on('error', (error: Error) => void this.stop(amqpError(error, action).message));
      const { queue } = await channel.assertQueue('', {
        exclusive: true,
        autoDelete: true,
        durable: false,
        arguments: {
          // explicit: a vhost default of quorum would refuse an exclusive queue
          'x-queue-type': 'classic',
          'x-max-length': TAIL_QUEUE_MAX_LENGTH,
          'x-overflow': 'drop-head',
        },
      });
      this.queue = queue;
      const { exchange, binding } = this.target;
      await channel.bindQueue(queue, exchange, binding.routingKey, binding.arguments);
      await channel.prefetch(TAIL_PREFETCH);
      await channel.consume(queue, (message) => {
        if (message) {
          this.pending.push(message);
        } else {
          void this.stop('The tail queue was deleted.');
        }
      });
    } catch (error) {
      await this.stop();
      throw amqpError(error, action);
    }
  }

  /** Starts delivering to `send`, at most TAIL_MAX_RATE_PER_SECOND messages a second. */
  pipe(send: (event: TailEvent) => void): void {
    this.send = send;
    send({
      type: 'started',
      queue: this.queue,
      maxRatePerSecond: TAIL_MAX_RATE_PER_SECOND,
      queueLimit: TAIL_QUEUE_MAX_LENGTH,
    });
    this.timer = setInterval(() => this.flush(), TAIL_TICK_MS);
  }

  private flush() {
    const batch = this.pending.splice(0, MESSAGES_PER_TICK);
    const receivedAt = new Date().toISOString();
    for (const message of batch) {
      this.send?.({
        type: 'message',
        message: { ...toViewedMessage(message, DEFAULT_PEEK_TRUNCATE_BYTES), receivedAt },
      });
      this.channel?.ack(message);
    }
  }

  /** Ends the tail; closing the connection deletes the queue. Safe to call more than once. */
  async stop(reason?: string): Promise<void> {
    if (this.ended) {
      return;
    }
    this.ended = true;
    clearInterval(this.timer);
    if (reason) {
      this.send?.({ type: 'ended', reason });
    }
    this.onEnd();
    const session = this.session;
    this.session = undefined;
    this.channel = undefined;
    await session?.close();
  }
}
