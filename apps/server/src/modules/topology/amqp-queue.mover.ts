import type { Message, Options } from 'amqplib';
import { AmqpSession } from '../../platform/amqp/amqp.session.js';

/** Messages taken per round: published, confirmed, then acknowledged together. */
const BATCH_SIZE = 200;
const SESSION = { connectionName: 'rabbit-ui queue edit', timeoutMs: 10_000 };

/** amqplib's message properties that are published again as they were. */
const KEPT_PROPERTIES = [
  'contentType',
  'contentEncoding',
  'headers',
  'deliveryMode',
  'priority',
  'correlationId',
  'replyTo',
  'expiration',
  'messageId',
  'timestamp',
  'type',
  'appId',
] as const;

function publishOptions(message: Message, user: string): Options.Publish {
  const source = message.properties as unknown as Record<string, unknown>;
  const options: Record<string, unknown> = { mandatory: true };
  for (const key of KEPT_PROPERTIES) {
    if (source[key] !== undefined) {
      options[key] = source[key];
    }
  }
  // the broker refuses a user id other than the publishing user's: keep it only when it is ours
  if (source.userId === user) {
    options.userId = user;
  }
  return options as Options.Publish;
}

/** Moves messages between two queues of one vhost over AMQP, without the shovel plugin. */
export class AmqpQueueMover {
  /** `url`: an AMQP URL of the vhost, with the credentials the move runs as. */
  constructor(private readonly url: string) {}

  /**
   * Moves the messages of queue `from` to queue `to` (docs/editing.md#moving-messages). Each round
   * takes up to BATCH_SIZE messages, publishes them to `to` through the default exchange and
   * acknowledges them only once the broker confirmed every one – a failure leaves them in
   * `from`. Returns when `from` has no ready message. Closing the session returns
   * unacknowledged messages to `from`.
   */
  async move(from: string, to: string, onMoved: (count: number) => void): Promise<void> {
    const user = decodeURIComponent(new URL(this.url).username);
    await AmqpSession.use(this.url, SESSION, async (session) => {
      const channel = await session.confirmChannel();
      let returned = false;
      // mandatory: a message with nowhere to go comes back instead of being dropped
      channel.on('return', () => {
        returned = true;
      });
      for (;;) {
        const batch: Message[] = [];
        while (batch.length < BATCH_SIZE) {
          const message = await channel.get(from, { noAck: false });
          if (message === false) {
            break;
          }
          batch.push(message);
        }
        const last = batch.at(-1);
        if (!last) {
          return;
        }
        for (const message of batch) {
          channel.publish('', to, message.content, publishOptions(message, user));
        }
        await channel.waitForConfirms();
        if (returned) {
          throw new Error(`Queue ${to} did not take the messages; they stay in ${from}.`);
        }
        channel.ack(last, true);
        onMoved(batch.length);
      }
    });
  }

  /** Ready messages and consumers of `queue`, exactly – the Management API's counts lag. */
  async state(queue: string): Promise<{ ready: number; consumers: number }> {
    return AmqpSession.use(this.url, SESSION, async (session) => {
      const channel = await session.channel();
      const state = await channel.checkQueue(queue);
      return { ready: state.messageCount, consumers: state.consumerCount };
    });
  }
}
