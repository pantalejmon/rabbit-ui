import { detectCapabilities } from '@rabbit-ui/core/capabilities/capabilities.logic';
import type {
  ConnectionInput,
  ConnectionSummary,
  KubernetesDiscoveryStatus,
  TestConnectionResult,
} from '@rabbit-ui/core/connections/contract.dto';
import {
  CONNECTIONS_FILE_FORMAT,
  CONNECTIONS_FILE_VERSION,
} from '@rabbit-ui/core/connections/transfer.constants';
import type {
  ConnectionsFile,
  ImportConnectionsResult,
} from '@rabbit-ui/core/connections/transfer.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { MAX_PROMETHEUS_URLS, MAX_SELECTOR_LENGTH } from '../../platform/config/config.schema.js';
import { toProblem } from '../../platform/http/problem.logic.js';
import { parse } from '../../platform/http/validation.util.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from './connection.registry.js';
import { portableConnection } from './connection-transfer.logic.js';
import type { KubernetesDiscovery } from './kubernetes.discovery.js';

const connectionInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Name is required').max(100),
  managementUrl: z.string().trim().min(1, 'Management URL is required').max(2000),
  amqpUrl: z.string().trim().max(2000).optional(),
  prometheusUrls: z.array(z.string().trim().min(1).max(2000)).max(MAX_PROMETHEUS_URLS).optional(),
  prometheusServer: z
    .object({
      url: z.string().trim().min(1, 'Prometheus server URL is required').max(2000),
      selector: z.string().max(MAX_SELECTOR_LENGTH).optional(),
      auth: z.discriminatedUnion('type', [
        z.object({
          type: z.literal('basic'),
          username: z.string().min(1).max(256),
          password: z.string().max(4096).optional(),
        }),
        z.object({ type: z.literal('bearer'), token: z.string().max(16_384).optional() }),
        z.object({ type: z.literal('none') }),
      ]),
    })
    .optional(),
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

/** Connections, at most, in one import. */
const MAX_IMPORT_CONNECTIONS = 500;

const connectionsFile = z.object({
  format: z.literal(CONNECTIONS_FILE_FORMAT, 'This is not a rabbit-ui connections file'),
  version: z.literal(CONNECTIONS_FILE_VERSION, 'This connections file needs a newer rabbit-ui'),
  exportedAt: z.string().max(64).optional(),
  connections: z.array(connectionInput).max(MAX_IMPORT_CONNECTIONS),
});

export function registerConnectionRoutes(
  app: FastifyInstance,
  registry: ConnectionRegistry,
  guard: WriteGuard,
  discovery?: KubernetesDiscovery,
): void {
  app.get(
    '/api/kubernetes-discovery',
    async (): Promise<KubernetesDiscoveryStatus> =>
      discovery?.status() ?? { enabled: false, clusters: 0, notes: [] },
  );
  app.get<{ Params: { id: string } }>(
    '/api/connections/:id/kubernetes-objects',
    async (req): Promise<readonly ManagedObject[]> => {
      registry.get(req.params.id); // 404 for an unknown connection
      return discovery?.managedObjects(req.params.id) ?? [];
    },
  );
  app.get('/api/connections', async (req): Promise<ConnectionSummary[]> =>
    registry
      .list()
      .map((connection) => ({ ...connection, role: guard.roleOf(req.caller, connection.id) })),
  );

  // Connection settings belong to no single connection: only a role on all of them counts.
  const assertMayEdit = (req: FastifyRequest) =>
    guard.assertAllowed(req.caller, undefined, 'connection.edit');

  app.post('/api/connections', async (req, reply) => {
    assertMayEdit(req);
    const created = await registry.add(parseInput(req.body));
    reply.code(201);
    return created;
  });

  app.put<{ Params: { id: string } }>('/api/connections/:id', async (req) => {
    assertMayEdit(req);
    return registry.update(req.params.id, parseInput(req.body));
  });

  app.delete<{ Params: { id: string } }>('/api/connections/:id', async (req, reply) => {
    assertMayEdit(req);
    await registry.remove(req.params.id);
    reply.code(204);
  });

  /** Every connection without its secrets (docs/configuration.md#import-and-export). */
  app.get('/api/connections/export', async (req): Promise<ConnectionsFile> => {
    assertMayEdit(req);
    return {
      format: CONNECTIONS_FILE_FORMAT,
      version: CONNECTIONS_FILE_VERSION,
      exportedAt: new Date().toISOString(),
      connections: registry.configs().map(portableConnection),
    };
  });

  app.post('/api/connections/import', async (req): Promise<ImportConnectionsResult> => {
    assertMayEdit(req);
    const file = parse(connectionsFile, req.body);
    return registry.importConnections(file.connections as ConnectionInput[]);
  });

  /** Tests unsaved settings. Always 200 – the result says whether it worked. */
  app.post('/api/connections/test', async (req): Promise<TestConnectionResult> => {
    assertMayEdit(req);
    const input = parseInput(req.body);
    const started = performance.now();
    const latencyMs = () => Math.round(performance.now() - started);
    try {
      const capabilities = await detectCapabilities(registry.testClient(input));
      return { ok: true, latencyMs: latencyMs(), capabilities };
    } catch (error) {
      return { ok: false, latencyMs: latencyMs(), problem: toProblem(error).body };
    }
  });

  app.get<{ Params: { id: string }; Querystring: { refresh?: string } }>(
    '/api/connections/:id/capabilities',
    async (req) => registry.capabilities(req.params.id, req.caller, req.query.refresh === '1'),
  );
}
