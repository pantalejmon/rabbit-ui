import { connect, type Channel, type ConsumeMessage } from 'amqplib';
import type { MessageProperties } from '@rabbit-ui/core/management/resources';
import {
  DEFAULT_PEEK_TRUNCATE_BYTES,
  MAX_STREAM_SCAN,
  type StreamReadRequest,
  type StreamReadResult,
  type StreamReadStop,
} from '@rabbit-ui/core/messages/contract';
import { StreamPage, type StreamMessage, type StreamOffset } from '@rabbit-ui/core/messages/stream';
import { amqpError } from './amqp-error.logic.js';
import { toViewedMessage } from './amqp-delivery.logic.js';

const CONNECT_TIMEOUT_MS = 8_000;
/** No delivery for this long means the reader reached the end of the stream. */
const END_OF_STREAM_IDLE_MS = 1_500;
/** A read never takes longer, however slowly the broker delivers. */
const READ_DEADLINE_MS = 15_000;
/** Stream consumers need a prefetch; the broker sends this many unacknowledged messages ahead. */
const STREAM_PREFETCH = 500;
const OFFSET_HEADER = 'x-stream-offset';

/** The `x-stream-offset` consumer argument. A timestamp must travel as an AMQP timestamp. */
function offsetArgument(offset: StreamOffset): unknown {
  switch (offset.kind) {
    case 'first':
    case 'last':
      return offset.kind;
    case 'offset':
      return offset.value;
    case 'timestamp':
      return { '!': 'timestamp', value: Math.floor(Date.parse(offset.value) / 1000) };
  }
}

/** The offset travels as a header; it is shown as `offset`, so it is not repeated as a header. */
function streamMessage(message: ConsumeMessage): StreamMessage {
  const viewed = toViewedMessage(message, DEFAULT_PEEK_TRUNCATE_BYTES);
  const { [OFFSET_HEADER]: offset, ...headers } = viewed.properties.headers ?? {};
  const properties: MessageProperties = { ...viewed.properties, headers };
  if (Object.keys(headers).length === 0) {
    delete properties.headers;
  }
  return { ...viewed, properties, offset: typeof offset === 'number' ? offset : -1 };
}

/**
 * Reads one page of a stream with a short-lived AMQP consumer. Reading a stream does
 * not remove or change anything: the consumer only moves its own offset, and it is
 * gone when the read returns. See docs/messages.md#stream-reader.
 */
export async function readStream(url: string, req: StreamReadRequest): Promise<StreamReadResult> {
  const action = `read stream "${req.queue}"`;
  const model = await connect(url, {
    clientProperties: { connection_name: 'rabbit-ui stream reader' },
    timeout: CONNECT_TIMEOUT_MS,
  }).catch((error: unknown) => {
    throw amqpError(error, action);
  });
  try {
    const channel = await model.createChannel();
    // A channel error also rejects the pending operation, which is where it is handled.
    channel.on('error', () => undefined);
    await channel.prefetch(STREAM_PREFETCH);
    return await consumePage(channel, req);
  } catch (error) {
    throw amqpError(error, action);
  } finally {
    await model.close().catch(() => undefined);
  }
}

function consumePage(channel: Channel, req: StreamReadRequest): Promise<StreamReadResult> {
  const page = new StreamPage(req.count, MAX_STREAM_SCAN, req.filter);
  return new Promise((resolve, reject) => {
    let idle: NodeJS.Timeout | undefined;
    let done = false;
    const finish = (stop: StreamReadStop) => {
      if (!done) {
        done = true;
        clearTimeout(idle);
        clearTimeout(deadline);
        resolve(page.result(stop));
      }
    };
    const deadline = setTimeout(() => finish('time-limit'), READ_DEADLINE_MS);
    const waitForMore = () => {
      clearTimeout(idle);
      idle = setTimeout(() => finish('end'), END_OF_STREAM_IDLE_MS);
    };
    channel
      .consume(
        req.queue,
        (message) => {
          if (done) {
            return;
          }
          if (!message) {
            finish('end'); // the broker cancelled the consumer: the stream was deleted
            return;
          }
          // Streams hand out credit per acknowledged message; without acks the read stalls.
          channel.ack(message);
          const stop = page.add(streamMessage(message));
          if (stop) {
            finish(stop);
          } else {
            waitForMore();
          }
        },
        { noAck: false, arguments: { [OFFSET_HEADER]: offsetArgument(req.offset) } },
      )
      .then(waitForMore, (error: unknown) => {
        done = true;
        clearTimeout(deadline);
        reject(error);
      });
  });
}
