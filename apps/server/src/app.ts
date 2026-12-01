import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import {
  type ApiProblem,
  type AppMeta,
  type ConnectionInput,
  type TestConnectionResult,
  type TopologyStreamEvent,
  detectCapabilities,
} from '@rabbit-ui/core';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { ConnectionRegistry } from './connections.js';
import { parse, toProblem } from './problems.js';
import { registerEditRoutes } from './edit-routes.js';
import { WriteGuard } from './guard.js';
import { registerShovelRoutes } from './shovel-routes.js';
import { TopologyHub, type HubOptions } from './topology-hub.js';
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
  hub?: Partial<HubOptions>;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, logger } = options;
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

  const hub = new TopologyHub(registry, app.log, options.hub);
  app.addHook('onClose', async () => hub.close());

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

  const objectQuery = z.object({ vhost: z.string(), name: z.string() });
  app.get<ById>('/api/connections/:id/queue', async (req) => {
    const q = parse(objectQuery, req.query);
    return client(req.params.id).queue(q.vhost, q.name);
  });
  app.get<ById>('/api/connections/:id/exchange', async (req) => {
    const q = parse(objectQuery, req.query);
    return client(req.params.id).exchange(q.vhost, q.name);
  });

  // ---------------------------------------------------------------- topology

  const topologyQuery = z.object({
    vhost: z.string({ error: 'vhost is required' }),
    interval: z.coerce.number().int().positive().optional(),
  });

  app.get<ById>('/api/connections/:id/topology', async (req) => {
    const q = parse(topologyQuery, req.query);
    return hub.fetch(req.params.id, q.vhost);
  });

  /** Server-sent events: `topology` on structure change, `stats` otherwise. */
  app.get<ById>('/api/connections/:id/topology/stream', (req, reply) => {
    const q = parse(topologyQuery, req.query);
    const connId = req.params.id;
    registry.get(connId); // 404 before switching to a stream
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no', // nginx / ingress: do not buffer
    });
    res.write('retry: 3000\n\n');
    const send = (e: TopologyStreamEvent) => {
      res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    };
    const unsubscribe = hub.subscribe(connId, q.vhost, q.interval, send);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  const guard = new WriteGuard(config, registry, app.log);
  registerShovelRoutes(app, registry, guard);
  registerEditRoutes(app, registry, guard);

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

function sendError(
  reply: FastifyReply,
  e: unknown,
  log: { error: (o: object, msg: string) => void },
) {
  const { status, body } = toProblem(e);
  if (status >= 500 && body.error === 'internal') log.error({ err: e }, 'unhandled error');
  return reply.code(status).send(body);
}
