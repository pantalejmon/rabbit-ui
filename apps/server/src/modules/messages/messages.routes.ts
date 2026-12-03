import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DEFAULT_PEEK_TRUNCATE_BYTES,
  MAX_PEEK_COUNT,
  MAX_PUBLISH_BATCH,
} from '@rabbit-ui/core/messages/contract';
import { MAX_PRIORITY } from '@rabbit-ui/core/messages/draft';
import { parse } from '../../platform/http/validation.js';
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

export function registerMessageRoutes(app: FastifyInstance, messages: MessageService): void {
  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/publish', async (req) =>
    messages.publish(req.params.id, parse(publishBody, req.body)),
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/messages/peek', async (req) =>
    messages.peek(req.params.id, parse(peekBody, req.body)),
  );
}
