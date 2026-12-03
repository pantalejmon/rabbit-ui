import type {
  PeekRequest,
  PeekResult,
  PublishRequest,
  PublishResult,
} from '@rabbit-ui/core/messages/contract';
import { DEFAULT_PEEK_TRUNCATE_BYTES } from '@rabbit-ui/core/messages/contract';
import { normaliseGotMessage, PEEK_ACK_MODE, peekUnsupported } from '@rabbit-ui/core/messages/peek';
import { toProblem } from '../../platform/http/problem.js';
import { ValidationError } from '../../platform/http/validation.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

/** Publishing and fetching messages through the Management API. Both change the broker. */
export class MessageService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  /**
   * Publishes the messages one by one, in order. The API has no batch publish
   * and nothing can be unpublished, so a failure stops the run and the result
   * says how far it got. A failure on the first message is an ordinary error.
   */
  async publish(connId: string, req: PublishRequest): Promise<PublishResult> {
    const client = this.registry.client(connId);
    const target = { vhost: req.vhost, exchange: req.exchange, messages: req.messages.length };
    return this.guard.write(connId, 'message.publish', target, async () => {
      const result: PublishResult = { published: 0, routed: 0, unrouted: [] };
      for (const [index, message] of req.messages.entries()) {
        try {
          const { routed } = await client.publish(req.vhost, req.exchange, message);
          result.published++;
          if (routed) {
            result.routed++;
          } else {
            result.unrouted.push(index);
          }
        } catch (e) {
          if (index === 0) {
            throw e;
          }
          return { ...result, failed: { index, problem: toProblem(e).body } };
        }
      }
      return result;
    });
  }

  /** Fetches messages with `basic.get`; `mode` decides whether they go back to the queue. */
  async peek(connId: string, req: PeekRequest): Promise<PeekResult> {
    const client = this.registry.client(connId);
    const queue = await client.queue(req.vhost, req.queue);
    const unsupported = peekUnsupported(queue.type ?? 'classic');
    if (unsupported) {
      throw new ValidationError([{ path: 'queue', message: unsupported }]);
    }
    const action = req.mode === 'consume' ? 'message.consume' : 'message.peek';
    const got = await this.guard.write(
      connId,
      action,
      { vhost: req.vhost, queue: req.queue, count: req.count },
      () =>
        client.getMessages(req.vhost, req.queue, {
          count: req.count,
          ackmode: PEEK_ACK_MODE[req.mode],
          encoding: 'auto',
          truncate: req.truncateBytes ?? DEFAULT_PEEK_TRUNCATE_BYTES,
        }),
    );
    return { messages: got.map(normaliseGotMessage) };
  }
}
