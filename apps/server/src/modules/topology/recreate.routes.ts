import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import { exchangeBody, queueBody } from './object-edit.routes.js';
import type { RecreateService } from './recreate.service.js';

/** RabbitMQ's limit for queue and exchange names, in characters of the short string. */
const MAX_NAME_LENGTH = 255;
const newName = z.string().min(1).max(MAX_NAME_LENGTH);

const queueEditBody = z.object({ name: newName, draft: queueBody });
const exchangeEditBody = z.object({ name: newName, draft: exchangeBody });

type ObjectParams = { id: string; vhost: string; name: string };

/** Editing queues and exchanges by declaring them again (docs/editing.md). */
export function registerRecreateRoutes(app: FastifyInstance, edits: RecreateService): void {
  app.post<{ Params: ObjectParams }>(
    '/api/connections/:id/queues/:vhost/:name/edit',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      const job = await edits.editQueue(
        req.caller,
        id,
        vhost,
        name,
        parse(queueEditBody, req.body),
      );
      reply.code(202);
      return job;
    },
  );

  app.post<{ Params: ObjectParams }>(
    '/api/connections/:id/exchanges/:vhost/:name/edit',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      const body = parse(exchangeEditBody, req.body);
      const job = await edits.editExchange(req.caller, id, vhost, name, body);
      reply.code(202);
      return job;
    },
  );

  app.get<{ Params: { id: string; job: string } }>('/api/connections/:id/edits/:job', async (req) =>
    edits.job(req.caller, req.params.id, req.params.job),
  );
}
