import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type {
  MoveRequest,
  MoveResult,
  PeekRequest,
  PeekResult,
  PublishRequest,
  PublishResult,
} from '@rabbit-ui/core/messages/contract.dto';
import { DEFAULT_PEEK_TRUNCATE_BYTES } from '@rabbit-ui/core/messages/contract.constants';
import { moveShovelName, moveShovelValue } from '@rabbit-ui/core/messages/move.logic';
import {
  normaliseGotMessage,
  PEEK_ACK_MODE,
  peekUnsupported,
} from '@rabbit-ui/core/messages/peek.logic';
import { AppError } from '../../platform/http/app.error.js';
import { toProblem } from '../../platform/http/problem.logic.js';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

/** Publishing, fetching and moving messages through the Management API. All change the broker. */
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
  async publish(caller: Caller, connId: string, req: PublishRequest): Promise<PublishResult> {
    const client = this.registry.client(connId, caller);
    const target = { vhost: req.vhost, exchange: req.exchange, messages: req.messages.length };
    return this.guard.write(caller, connId, 'message.publish', target, async () => {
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
        } catch (error) {
          if (index === 0) {
            throw error;
          }
          return { ...result, failed: { index, problem: toProblem(error).body } };
        }
      }
      return result;
    });
  }

  /** Fetches messages with `basic.get`; `mode` decides whether they go back to the queue. */
  async peek(caller: Caller, connId: string, req: PeekRequest): Promise<PeekResult> {
    const client = this.registry.client(connId, caller);
    const queue = await client.queue(req.vhost, req.queue);
    const unsupported = peekUnsupported(queue.type ?? 'classic');
    if (unsupported) {
      throw new ValidationError([{ path: 'queue', message: unsupported }]);
    }
    const action = req.mode === 'consume' ? 'message.consume' : 'message.peek';
    const got = await this.guard.write(
      caller,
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

  /**
   * Moves the messages a queue holds now to another queue or exchange with a temporary
   * shovel that deletes itself when done. Both ends must exist; nothing is declared.
   */
  async move(caller: Caller, connId: string, req: MoveRequest): Promise<MoveResult> {
    const capabilities = await this.registry.capabilities(connId, caller);
    const shovels = capabilities.features['shovels.manage'];
    if (shovels.status === 'unavailable') {
      throw new AppError('validation', `Moving uses a shovel. ${shovels.note ?? ''}`.trim());
    }
    const client = this.registry.client(connId, caller);
    const source = await client.queue(req.vhost, req.queue);
    if (source.type === 'stream') {
      throw new ValidationError([
        { path: 'queue', message: 'Streams keep their messages; there is nothing to move out.' },
      ]);
    }
    // statistics lag by up to the stats interval, so an "empty" queue is not refused:
    // on a really empty queue the shovel moves nothing and deletes itself
    const messages = source.messages_ready ?? 0;
    const { destination } = req;
    if (destination.kind === 'queue' && destination.queue === req.queue) {
      throw new ValidationError([
        { path: 'destination', message: 'Source and destination are the same queue.' },
      ]);
    }
    await this.assertDestinationExists(caller, connId, req);
    const shovel = moveShovelName(req.queue, new Date());
    const value = moveShovelValue(req.vhost, req.queue, destination, capabilities.broker.version);
    await this.guard.write(
      caller,
      connId,
      'message.move',
      { vhost: req.vhost, queue: req.queue, destination, shovel, messages },
      () => client.setParameter('shovel', req.vhost, shovel, value),
    );
    return { shovel, messages };
  }

  private async assertDestinationExists(
    caller: Caller,
    connId: string,
    req: MoveRequest,
  ): Promise<void> {
    const client = this.registry.client(connId, caller);
    const { destination } = req;
    try {
      await (destination.kind === 'queue'
        ? client.queue(req.vhost, destination.queue)
        : client.exchange(req.vhost, destination.exchange));
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        throw new ValidationError([
          { path: 'destination', message: `The destination ${destination.kind} does not exist.` },
        ]);
      }
      throw error;
    }
  }
}
