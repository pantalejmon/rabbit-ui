import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import {
  isManagementApiError,
  type ApiProblem,
  type AppMeta,
  type ConnectionInput,
  type TestConnectionResult,
  detectCapabilities,
} from '@rabbit-ui/core';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { ConnectionRegistry, RegistryError } from './connections.js';
import { VERSION } from './version.js';

const connectionInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Name is required').max(100),
  managementUrl: z.string().trim().min(1, 'Management URL is required'),
  amqpUrl: z.string().trim().optional(),
  environment: z.enum(['dev', 'test', 'staging', 'prod', 'other']).optional(),
  color: z.string().optional(),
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

const vhostQuery = z.object({ vhost: z.string().optional() });

export interface BuildAppOptions {
  config: AppConfig;
  /** Override the logger (tests pass `false`). */
  logger?: boolean | object;
}

export async function buildApp({ config, logger }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ?? {
      level: config.server.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    // Broker object names can be long.
    routerOptions: { maxParamLength: 1000 },
    bodyLimit: 5 * 1024 * 1024,
  });

  const registry = new ConnectionRegistry(config.connections, {
    dataDir: config.server.dataDir,
    allowEdit: config.server.allowConnectionEdit,
  });

  app.setErrorHandler((error, request, reply) => sendError(reply, error, request.log));

  // ------------------------------------------------------------------ health

  app.get('/healthz', async () => ({ status: 'ok' }));
  app.get('/readyz', async () => ({ status: 'ok', connections: registry.list().length }));

  // -------------------------------------------------------------------- meta

  app.get('/api/meta', async (): Promise<AppMeta> => ({
    name: 'rabbit-ui',
    version: VERSION,
    readOnly: config.server.readOnly,
    allowConnectionEdit: config.server.allowConnectionEdit,
    persistentConnections: registry.persistent,
  }));

  // ------------------------------------------------------------- connections

  app.get('/api/connections', async () => registry.list());

  app.post('/api/connections', async (req, reply) => {
    const input = parse(connectionInputSchema, req.body) as ConnectionInput;
    reply.code(201);
    return registry.add(input);
  });

  app.put<{ Params: { id: string } }>('/api/connections/:id', async (req) => {
    const input = parse(connectionInputSchema, req.body) as ConnectionInput;
    return registry.update(req.params.id, input);
  });

  app.delete<{ Params: { id: string } }>('/api/connections/:id', async (req, reply) => {
    await registry.remove(req.params.id);
    reply.code(204);
  });

  /** Tests unsaved connection settings. Always 200 – the result says whether it worked. */
  app.post('/api/connections/test', async (req): Promise<TestConnectionResult> => {
    const input = parse(connectionInputSchema, req.body) as ConnectionInput;
    const started = performance.now();
    try {
      const capabilities = await detectCapabilities(registry.testClient(input));
      return { ok: true, latencyMs: Math.round(performance.now() - started), capabilities };
    } catch (e) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - started),
        problem: toProblem(e).body,
      };
    }
  });

  app.get<{ Params: { id: string }; Querystring: { refresh?: string } }>(
    '/api/connections/:id/capabilities',
    async (req) => registry.capabilities(req.params.id, req.query.refresh === '1'),
  );

  // -------------------------------------------------------- broker read API

  type ById = { Params: { id: string }; Querystring: { vhost?: string } };
  const client = (id: string) => registry.client(id);
  const vhostOf = (q: unknown) => parse(vhostQuery, q).vhost || undefined;

  app.get<ById>('/api/connections/:id/overview', async (req) => client(req.params.id).overview());
  app.get<ById>('/api/connections/:id/nodes', async (req) => client(req.params.id).nodes());
  app.get<ById>('/api/connections/:id/vhosts', async (req) =>
    client(req.params.id).vhosts({
      columns: [
        'name',
        'description',
        'tags',
        'messages',
        'messages_ready',
        'messages_unacknowledged',
        'default_queue_type',
        'cluster_state',
      ],
    }),
  );
  app.get<ById>('/api/connections/:id/exchanges', async (req) =>
    client(req.params.id).exchanges(vhostOf(req.query)),
  );
  app.get<ById>('/api/connections/:id/queues', async (req) =>
    client(req.params.id).queues(vhostOf(req.query)),
  );
  app.get<ById>('/api/connections/:id/bindings', async (req) =>
    client(req.params.id).bindings(vhostOf(req.query)),
  );

  app.all('/api/*', async (_req, reply) => {
    reply
      .code(404)
      .send({ error: 'not_found', message: 'Unknown API endpoint' } satisfies ApiProblem);
  });

  // ---------------------------------------------------------------- static UI

  const uiDir = resolveUiDir(config.server.uiDir);
  if (uiDir) {
    await app.register(fastifyStatic, { root: uiDir, wildcard: false });
    // SPA fallback: every non-API GET renders index.html.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      reply.code(404).send({ error: 'not_found', message: 'Not found' } satisfies ApiProblem);
    });
  } else {
    app.log.warn(
      'UI build not found – serving API only (run `pnpm build` or use the Vite dev server)',
    );
  }

  return app;
}

function resolveUiDir(configured: string | undefined): string | undefined {
  const candidates = configured
    ? [configured]
    : [
        // Bundled next to the server (Docker image, npm package)
        fileURLToPath(new URL('../public', import.meta.url)),
        // Monorepo checkout
        fileURLToPath(new URL('../../../packages/ui/dist', import.meta.url)),
      ];
  return candidates.find((dir) => existsSync(`${dir}/index.html`));
}

class ValidationError extends Error {
  constructor(readonly details: unknown) {
    super('Invalid request');
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ValidationError(
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

function toProblem(e: unknown): { status: number; body: ApiProblem } {
  if (isManagementApiError(e)) {
    const status =
      e.kind === 'not_found'
        ? 404
        : e.kind === 'bad_request'
          ? 400
          : e.kind === 'conflict'
            ? 409
            : 502;
    const body: ApiProblem = { error: e.kind, message: e.message };
    if (e.status !== undefined) body.upstreamStatus = e.status;
    if (e.brokerReason !== undefined) body.brokerReason = e.brokerReason;
    return { status, body };
  }
  if (e instanceof RegistryError) {
    const status = { not_found: 404, conflict: 409, read_only: 403, validation: 400 }[e.code];
    return { status, body: { error: e.code, message: e.message } };
  }
  if (e instanceof ValidationError) {
    return { status: 400, body: { error: 'validation', message: e.message, details: e.details } };
  }
  const fastifyStatus = (e as { statusCode?: number }).statusCode;
  if (fastifyStatus && fastifyStatus < 500) {
    return { status: fastifyStatus, body: { error: 'validation', message: (e as Error).message } };
  }
  return { status: 500, body: { error: 'internal', message: 'Internal server error' } };
}

function sendError(
  reply: FastifyReply,
  e: unknown,
  log: { error: (o: object, msg: string) => void },
) {
  const { status, body } = toProblem(e);
  if (status >= 500 && body.error === 'internal') log.error({ err: e }, 'unhandled error');
  return reply.code(status).send(body);
}
