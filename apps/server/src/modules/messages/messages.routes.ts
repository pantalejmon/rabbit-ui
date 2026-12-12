import {
  DEFAULT_PEEK_TRUNCATE_BYTES,
  MAX_PEEK_COUNT,
  MAX_PUBLISH_BATCH,
  MAX_STREAM_READ_COUNT,
} from '@rabbit-ui/core/messages/contract.constants';
import { MAX_PRIORITY } from '@rabbit-ui/core/messages/draft.logic';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { AmqpMessageService } from './amqp-message.service.js';
import type { MessageService } from './message.service.js';

/** Short AMQP strings (shortstr) are limited to 255 bytes. */
const SHORT_STRING_MAX = 255;
const shortString = z.string().max(SHORT_STRING_MAX).optional();

const properties = z
  .object({
    content_type: shortString,
    content_encoding: shortString,
    delivery_mode: z.union([z.literal(1), z.literal(2)]).optional(),
    priority: z.number().int().min(0).max(MAX_PRIORITY).optional(),
    correlation_id: shortString,
    reply_to: shortString,
    expiration: z.string().regex(/^\d+$/, 'Expiration is a TTL in milliseconds').optional(),
    message_id: shortString,
    timestamp: z.number().int().nonnegative().optional(),
    type: shortString,
    user_id: shortString,
    app_id: shortString,
    headers: z.record(z.string().max(SHORT_STRING_MAX), z.unknown()).optional(),
  })
  .strict();

const publishBody = z.object({
  vhost: z.string().min(1),
  exchange: z.string(),
  messages: z
    .array(
      z.object({
        properties,
        routing_key: z.string().max(SHORT_STRING_MAX),
        payload: z.string(),
        payload_encoding: z.enum(['string', 'base64']),
      }),
    )
    .min(1)
    .max(MAX_PUBLISH_BATCH),
});

const peekBody = z.object({
  vhost: z.string().min(1),
  queue: z.string().min(1),
  count: z.number().int().min(1).max(MAX_PEEK_COUNT),
  mode: z.enum(['requeue', 'consume']),
  truncateBytes: z.number().int().min(1).max(DEFAULT_PEEK_TRUNCATE_BYTES).optional(),
});

const streamBody = z.object({
  vhost: z.string().min(1),
  queue: z.string().min(1),
  offset: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('first') }),
    z.object({ kind: z.literal('last') }),
    z.object({ kind: z.literal('offset'), value: z.number().int().nonnegative() }),
    z.object({ kind: z.literal('timestamp'), value: z.iso.datetime({ offset: true }) }),
  ]),
  count: z.number().int().min(1).max(MAX_STREAM_READ_COUNT),
  filter: z
    .object({
      text: z.string().max(SHORT_STRING_MAX).optional(),
      header: z
        .object({
          key: z.string().max(SHORT_STRING_MAX),
          value: z.string().max(SHORT_STRING_MAX).optional(),
        })
        .optional(),
    })
    .optional(),
});

const moveBody = z.object({
  vhost: z.string().min(1),
  queue: z.string().min(1),
  destination: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('queue'), queue: z.string().min(1) }),
    z.object({
      kind: z.literal('exchange'),
      exchange: z.string().min(1, 'The default exchange needs a queue as destination'),
      routingKey: z.string().max(SHORT_STRING_MAX),
    }),
  ]),
});

export function registerMessageRoutes(
  app: FastifyInstance,
  messages: MessageService,
  amqp: AmqpMessageService,
): void {
  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/publish', async (req) =>
    messages.publish(req.caller, req.params.id, parse(publishBody, req.body)),
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/peek', async (req) =>
    messages.peek(req.caller, req.params.id, parse(peekBody, req.body)),
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/stream', async (req) =>
    amqp.readStream(req.caller, req.params.id, parse(streamBody, req.body)),
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/move', async (req) =>
    messages.move(req.caller, req.params.id, parse(moveBody, req.body)),
  );
}
