import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { PolicyService } from './policy.service.js';

const policyBody = z.object({
  pattern: z.string().min(1),
  'apply-to': z
    .enum(['all', 'queues', 'exchanges', 'classic_queues', 'quorum_queues', 'streams'])
    .default('queues'),
  priority: z.number().int().default(0),
  definition: z.record(z.string(), z.unknown()),
});

type PolicyParams = { id: string; vhost: string; name: string };
type OperatorQuery = { operator?: string };

const isOperator = (operatorQuery: OperatorQuery) =>
  operatorQuery.operator === '1' || operatorQuery.operator === 'true';

export function registerPolicyRoutes(app: FastifyInstance, policies: PolicyService): void {
  app.get<{ Params: { id: string }; Querystring: { vhost?: string } }>(
    '/api/connections/:id/policies',
    async (req) => policies.list(req.caller, req.params.id, req.query.vhost || undefined),
  );

  app.put<{ Params: PolicyParams; Querystring: OperatorQuery }>(
    '/api/connections/:id/policies/:vhost/:name',
    async (req) => {
      const { id, vhost, name } = req.params;
      await policies.save(
        req.caller,
        id,
        vhost,
        name,
        parse(policyBody, req.body),
        isOperator(req.query),
      );
      return { ok: true };
    },
  );

  app.delete<{ Params: PolicyParams; Querystring: OperatorQuery }>(
    '/api/connections/:id/policies/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await policies.remove(req.caller, id, vhost, name, isOperator(req.query));
      reply.code(204);
    },
  );
}
