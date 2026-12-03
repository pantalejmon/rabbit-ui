import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.js';
import type { ShovelService } from './shovel.service.js';

type ShovelParams = { id: string; vhost: string; name: string };

const shovelValue = z.record(z.string(), z.unknown());
const saveBody = z.object({ value: shovelValue });
const checkBody = z.object({ vhost: z.string(), name: z.string().optional(), value: shovelValue });

export function registerShovelRoutes(app: FastifyInstance, shovels: ShovelService): void {
  app.get<{ Params: { id: string } }>('/api/connections/:id/shovels', async (req) =>
    shovels.list(req.params.id),
  );

  app.put<{ Params: ShovelParams }>('/api/connections/:id/shovels/:vhost/:name', async (req) => {
    const { id, vhost, name } = req.params;
    const created = await shovels.save(id, vhost, name, parse(saveBody, req.body).value);
    return { ok: true, created };
  });

  app.delete<{ Params: ShovelParams }>(
    '/api/connections/:id/shovels/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await shovels.remove(id, vhost, name);
      reply.code(204);
    },
  );

  app.post<{ Params: ShovelParams }>(
    '/api/connections/:id/shovels/:vhost/:name/restart',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await shovels.restart(id, vhost, name);
      reply.code(204);
    },
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/shovels/check', async (req) => {
    const b = parse(checkBody, req.body);
    return shovels.check(req.params.id, b.vhost, b.name, b.value);
  });
}
