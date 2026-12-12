import type { TailEvent } from '@rabbit-ui/core/messages/tail.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { toProblem } from '../../platform/http/problem.logic.js';
import { assertNotCrossSite } from '../../platform/http/same-origin.util.js';
import { openEventStream } from '../../platform/http/sse.util.js';
import { parse } from '../../platform/http/validation.util.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { AmqpMessageService } from './amqp-message.service.js';
import type { ExchangeTail } from './exchange.tail.js';

/** Binding keys are AMQP short strings. */
const PATTERN_MAX = 255;

const tailQuery = z.object({
  vhost: z.string().min(1),
  exchange: z.string(),
  pattern: z.string().max(PATTERN_MAX).default(''),
});

type ByConnection = { Params: { id: string }; Querystring: Record<string, string | undefined> };

/**
 * `GET /api/connections/:id/messages/tail` – server-sent `TailEvent`s for as long as the
 * client listens. Read-only and unknown connections fail as ordinary HTTP errors; anything
 * that goes wrong once the stream is open arrives as an `ended` event.
 */
export function registerTailRoutes(
  app: FastifyInstance,
  registry: ConnectionRegistry,
  guard: WriteGuard,
  amqp: AmqpMessageService,
): void {
  app.get<ByConnection>('/api/connections/:id/messages/tail', async (req, reply) => {
    const query = parse(tailQuery, req.query);
    const connId = req.params.id;
    registry.get(connId);
    guard.assertWritable(req.caller, connId, 'message.tail');
    assertNotCrossSite(req);

    let tail: ExchangeTail | undefined;
    const stream = openEventStream(req, reply);
    stream.onClose(() => void tail?.stop());
    const send = (tailEvent: TailEvent) => {
      stream.send(tailEvent.type, tailEvent);
      if (tailEvent.type === 'ended') {
        stream.end();
      }
    };
    try {
      tail = await amqp.openTail(req.caller, connId, query);
    } catch (error) {
      send({ type: 'ended', reason: toProblem(error).body.message });
      return;
    }
    if (stream.isClosed()) {
      await tail.stop(); // the client left while the queue was being set up
      return;
    }
    tail.pipe(send);
  });
}
