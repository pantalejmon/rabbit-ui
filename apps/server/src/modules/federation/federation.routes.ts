import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { FederationService } from './federation.service.js';

type NamedParams = { id: string; vhost: string; name: string };
type LinkParams = { id: string; vhost: string; node: string; link: string };

/** A set lists upstreams of one vhost; more than this is a mistake, not a topology. */
const MAX_SET_MEMBERS = 500;

const upstreamBody = z.object({ value: z.record(z.string(), z.unknown()) });
const setBody = z.object({
  value: z.array(z.record(z.string(), z.unknown())).max(MAX_SET_MEMBERS),
});

export function registerFederationRoutes(
  app: FastifyInstance,
  federation: FederationService,
): void {
  app.get<{ Params: { id: string } }>('/api/connections/:id/federation', async (req) =>
    federation.list(req.caller, req.params.id),
  );

  app.put<{ Params: NamedParams }>(
    '/api/connections/:id/federation/upstreams/:vhost/:name',
    async (req) => {
      const { id, vhost, name } = req.params;
      const value = parse(upstreamBody, req.body).value;
      return {
        ok: true,
        created: await federation.saveUpstream(req.caller, id, vhost, name, value),
      };
    },
  );

  app.delete<{ Params: NamedParams }>(
    '/api/connections/:id/federation/upstreams/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await federation.removeUpstream(req.caller, id, vhost, name);
      reply.code(204);
    },
  );

  app.put<{ Params: NamedParams }>(
    '/api/connections/:id/federation/upstream-sets/:vhost/:name',
    async (req) => {
      const { id, vhost, name } = req.params;
      const value = parse(setBody, req.body).value;
      return { ok: true, created: await federation.saveSet(req.caller, id, vhost, name, value) };
    },
  );

  app.delete<{ Params: NamedParams }>(
    '/api/connections/:id/federation/upstream-sets/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await federation.removeSet(req.caller, id, vhost, name);
      reply.code(204);
    },
  );

  app.post<{ Params: LinkParams }>(
    '/api/connections/:id/federation/links/:vhost/:node/:link/restart',
    async (req, reply) => {
      const { id, vhost, node, link } = req.params;
      await federation.restartLink(req.caller, id, vhost, node, link);
      reply.code(204);
    },
  );
}
