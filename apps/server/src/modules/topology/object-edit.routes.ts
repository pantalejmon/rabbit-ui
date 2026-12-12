import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { ObjectEditService } from './object-edit.service.js';

const args = z.record(z.string(), z.unknown()).default({});

export const exchangeBody = z.object({
  type: z.string().min(1),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  internal: z.boolean().default(false),
  arguments: args,
});

export const queueBody = z.object({
  type: z.enum(['classic', 'quorum', 'stream']).default('classic'),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  arguments: args,
});

const bindingRef = {
  vhost: z.string(),
  source: z.string(),
  destinationType: z.enum(['queue', 'exchange']),
  destination: z.string().min(1),
};
const bindingBody = z.object({
  ...bindingRef,
  routingKey: z.string().default(''),
  arguments: args,
});
const bindingDeleteQuery = z.object({ ...bindingRef, propertiesKey: z.string() });
const bindingReplaceBody = bindingBody.extend({ propertiesKey: z.string() });

type ObjectParams = { id: string; vhost: string; name: string };
type Flags = { ifUnused?: string; ifEmpty?: string };

const flag = (value: string | undefined) => value === '1' || value === 'true';

export function registerObjectEditRoutes(app: FastifyInstance, objects: ObjectEditService): void {
  app.put<{ Params: ObjectParams }>(
    '/api/connections/:id/exchanges/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await objects.createExchange(req.caller, id, vhost, name, parse(exchangeBody, req.body));
      reply.code(201);
      return { ok: true };
    },
  );

  app.delete<{ Params: ObjectParams; Querystring: Flags }>(
    '/api/connections/:id/exchanges/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await objects.deleteExchange(req.caller, id, vhost, name, flag(req.query.ifUnused));
      reply.code(204);
    },
  );

  app.put<{ Params: ObjectParams }>(
    '/api/connections/:id/queues/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await objects.createQueue(req.caller, id, vhost, name, parse(queueBody, req.body));
      reply.code(201);
      return { ok: true };
    },
  );

  app.delete<{ Params: ObjectParams; Querystring: Flags }>(
    '/api/connections/:id/queues/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await objects.deleteQueue(req.caller, id, vhost, name, {
        ifEmpty: flag(req.query.ifEmpty),
        ifUnused: flag(req.query.ifUnused),
      });
      reply.code(204);
    },
  );

  app.delete<{ Params: ObjectParams }>(
    '/api/connections/:id/queues/:vhost/:name/contents',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await objects.purgeQueue(req.caller, id, vhost, name);
      reply.code(204);
    },
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/bindings', async (req, reply) => {
    const { routingKey, arguments: bindingArgs, ...ref } = parse(bindingBody, req.body);
    await objects.createBinding(req.caller, req.params.id, ref, routingKey, bindingArgs);
    reply.code(201);
    return { ok: true };
  });

  /** Changes a binding's key or arguments: the binding named by `propertiesKey` is replaced. */
  app.put<{ Params: { id: string } }>('/api/connections/:id/bindings', async (req, reply) => {
    const {
      propertiesKey,
      routingKey,
      arguments: bindingArgs,
      ...ref
    } = parse(bindingReplaceBody, req.body);
    await objects.replaceBinding(
      req.caller,
      req.params.id,
      ref,
      propertiesKey,
      routingKey,
      bindingArgs,
    );
    reply.code(204);
  });

  app.delete<{ Params: { id: string } }>('/api/connections/:id/bindings', async (req, reply) => {
    const { propertiesKey, ...ref } = parse(bindingDeleteQuery, req.query);
    await objects.deleteBinding(req.caller, req.params.id, ref, propertiesKey);
    reply.code(204);
  });
}
