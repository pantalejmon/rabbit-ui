import type { StreamReadRequest, StreamReadResult } from '@rabbit-ui/core/messages/contract.dto';
import { tailBinding } from '@rabbit-ui/core/messages/tail.logic';
import { AppError } from '../../platform/http/app.error.js';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import { ExchangeTail } from './exchange.tail.js';
import { StreamReader } from './stream.reader.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

/** Open tails per rabbit-ui server; each holds an AMQP connection and a queue. */
const MAX_OPEN_TAILS = 10;

interface TailRequest {
  vhost: string;
  exchange: string;
  pattern: string;
}

/**
 * Message tools that need an AMQP connection, not only the Management API: the stream
 * reader and the live tail. Both use the connection's AMQP URL, pointed at the vhost.
 */
export class AmqpMessageService {
  private readonly tails = new Set<ExchangeTail>();

  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  private url(caller: Caller, connId: string, vhost: string, feature: string): string {
    const url = this.registry.amqpUrl(connId, vhost, caller);
    if (url === undefined) {
      throw new AppError(
        'validation',
        `${feature} needs an AMQP URL on the connection. Add one under Connections.`,
      );
    }
    return url;
  }

  /** Not a write: a stream consumer moves only its own offset. */
  async readStream(
    caller: Caller,
    connId: string,
    req: StreamReadRequest,
  ): Promise<StreamReadResult> {
    const url = this.url(caller, connId, req.vhost, 'Reading a stream');
    const queue = await this.registry.client(connId, caller).queue(req.vhost, req.queue);
    if (queue.type !== 'stream') {
      throw new ValidationError([
        { path: 'queue', message: `"${req.queue}" is not a stream. Use peek for other queues.` },
      ]);
    }
    return new StreamReader(url).read(req);
  }

  /**
   * Opens a tail: a write, because it declares a queue and a binding on the broker.
   * The caller pipes it to the client and stops it when the client goes away.
   */
  async openTail(caller: Caller, connId: string, req: TailRequest): Promise<ExchangeTail> {
    const url = this.url(caller, connId, req.vhost, 'A live tail');
    if (this.tails.size >= MAX_OPEN_TAILS) {
      throw new AppError(
        'conflict',
        `${MAX_OPEN_TAILS} tails are open on this rabbit-ui server already. Stop one first.`,
      );
    }
    const exchange = await this.registry.client(connId, caller).exchange(req.vhost, req.exchange);
    const binding = tailBinding(req.exchange, exchange.type, req.pattern);
    if ('error' in binding) {
      // a tail reports failures as one line of text, so no field-level details
      throw new AppError('validation', binding.error);
    }
    const target = { vhost: req.vhost, exchange: req.exchange, binding };
    return this.guard.write(caller, connId, 'message.tail', { ...target }, async () => {
      const tail = new ExchangeTail(url, target, () => this.tails.delete(tail));
      this.tails.add(tail);
      await tail.open();
      return tail;
    });
  }

  async close(): Promise<void> {
    await Promise.all(
      [...this.tails].map((exchangeTail) =>
        exchangeTail.stop('The rabbit-ui server is shutting down.'),
      ),
    );
  }
}
