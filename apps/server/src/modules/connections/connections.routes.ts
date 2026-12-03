import { detectCapabilities } from '@rabbit-ui/core/capabilities/capabilities';
import type { ConnectionInput, TestConnectionResult } from '@rabbit-ui/core/connections/contract';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { toProblem } from '../../platform/http/problem.js';
import { parse } from '../../platform/http/validation.js';
import type { ConnectionRegistry } from './connection-registry.js';

const connectionInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Name is required').max(100),
  managementUrl: z.string().trim().min(1, 'Management URL is required').max(2000),
  amqpUrl: z.string().trim().max(2000).optional(),
  environment: z.enum(['dev', 'test', 'staging', 'prod', 'other']).optional(),
  color: z.string().max(32).optional(),
  readOnly: z.boolean().optional(),
  auth: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('basic'),
      username: z.string().min(1),
      password: z.string().optional(),
    }),
    z.object({ type: z.literal('bearer'), token: z.string().optional() }),
    z.object({ type: z.literal('none') }),
  ]),
  tls: z
    .object({
      caFile: z.string().optional(),
      certFile: z.string().optional(),
      keyFile: z.string().optional(),
      insecureSkipVerify: z.boolean().optional(),
    })
    .optional(),
});

const parseInput = (body: unknown) => parse(connectionInput, body) as ConnectionInput;

export function registerConnectionRoutes(app: FastifyInstance, registry: ConnectionRegistry): void {
  app.get('/api/connections', async () => registry.list());

  app.post('/api/connections', async (req, reply) => {
    const created = await registry.add(parseInput(req.body));
    reply.code(201);
    return created;
  });

  app.put<{ Params: { id: string } }>('/api/connections/:id', async (req) =>
    registry.update(req.params.id, parseInput(req.body)),
  );

  app.delete<{ Params: { id: string } }>('/api/connections/:id', async (req, reply) => {
    await registry.remove(req.params.id);
    reply.code(204);
  });

  /** Tests unsaved settings. Always 200 – the result says whether it worked. */
  app.post('/api/connections/test', async (req): Promise<TestConnectionResult> => {
    const input = parseInput(req.body);
    const started = performance.now();
    const latencyMs = () => Math.round(performance.now() - started);
    try {
      const capabilities = await detectCapabilities(registry.testClient(input));
      return { ok: true, latencyMs: latencyMs(), capabilities };
    } catch (e) {
      return { ok: false, latencyMs: latencyMs(), problem: toProblem(e).body };
    }
  });

  app.get<{ Params: { id: string }; Querystring: { refresh?: string } }>(
    '/api/connections/:id/capabilities',
    async (req) => registry.capabilities(req.params.id, req.caller, req.query.refresh === '1'),
  );
}
