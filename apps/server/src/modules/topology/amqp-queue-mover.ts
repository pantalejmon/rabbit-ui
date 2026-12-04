import { connect, type Message, type Options } from 'amqplib';

/** Messages taken per round: published, confirmed, then acknowledged together. */
const BATCH_SIZE = 200;
const CONNECT_TIMEOUT_MS = 10_000;
const CONNECTION_NAME = 'rabbit-ui queue edit';

/**
 * A connection whose errors surface as rejected calls. amqplib also emits them as 'error'
 * events, which would crash the server without a listener.
 */
async function open(url: string) {
  const connection = await connect(url, {
    clientProperties: { connection_name: CONNECTION_NAME },
    timeout: CONNECT_TIMEOUT_MS,
  });
  connection.on('error', () => undefined);
  return connection;
}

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

/**
 * Moves the messages of queue `from` to queue `to` over AMQP, without the shovel plugin
 * (docs/editing.md#moving-messages). Each round takes up to BATCH_SIZE messages, publishes them
 * to `to` through the default exchange and acknowledges them only once the broker confirmed
 * every one – a failure leaves them in `from`. Returns when `from` has no ready message.
 */
export async function moveByAmqp(
  url: string,
  from: string,
  to: string,
  onMoved: (count: number) => void,
): Promise<void> {
  const user = decodeURIComponent(new URL(url).username);
  const connection = await open(url);
  try {
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => undefined);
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
  } finally {
    // closing returns unacknowledged messages to `from`; a failed close changes nothing more
    await connection.close().catch(() => undefined);
  }
}

/** Ready messages and consumers of `queue`, exactly – the Management API's counts lag. */
export async function queueState(
  url: string,
  queue: string,
): Promise<{ ready: number; consumers: number }> {
  const connection = await open(url);
  try {
    const channel = await connection.createChannel();
    channel.on('error', () => undefined);
    const state = await channel.checkQueue(queue);
    return { ready: state.messageCount, consumers: state.consumerCount };
  } finally {
    await connection.close().catch(() => undefined);
  }
}
