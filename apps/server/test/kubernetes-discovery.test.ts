import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RabbitmqClusterResource } from '@rabbit-ui/core/kubernetes/rabbitmq-cluster';
import type { TopologyResource } from '@rabbit-ui/core/kubernetes/topology-operator';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';
import { ConnectionRegistry } from '../src/modules/connections/connection-registry.js';
import { KubernetesDiscovery } from '../src/modules/connections/kubernetes-discovery.js';
import { KubeApi } from '../src/platform/kubernetes/kube-api.js';

/** Fake Kubernetes API: RabbitmqClusters and their default-user secrets. */
const TOKEN = 'service-account-token';
let clusters: RabbitmqClusterResource[];
/** Messaging Topology Operator resources by plural; a missing plural is not installed. */
let topology: Record<string, TopologyResource[] | number>;
let listStatus: number;
let requests: string[];
let api: Server;
let apiUrl: string;
let tokenFile: string;

const b64 = (s: string) => Buffer.from(s).toString('base64');

const cluster = (namespace: string, name: string): RabbitmqClusterResource => ({
  metadata: { name, namespace },
  status: {
    defaultUser: {
      secretReference: {
        name: `${name}-default-user`,
        namespace,
        keys: { username: 'username', password: 'password' },
      },
      serviceReference: { name, namespace },
    },
  },
});

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rabbit-ui-k8s-'));
  tokenFile = join(dir, 'token');
  writeFileSync(tokenFile, `${TOKEN}\n`);
  api = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    requests.push(path);
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      return send(401, { message: 'Unauthorized' });
    }
    const list =
      /^\/apis\/rabbitmq\.com\/v1beta1(?:\/namespaces\/([^/]+))?\/rabbitmqclusters$/.exec(path);
    if (list) {
      if (listStatus !== 200) {
        return send(listStatus, { message: 'nope' });
      }
      const ns = list[1] && decodeURIComponent(list[1]);
      return send(200, {
        items: clusters.filter((c) => ns === undefined || c.metadata?.namespace === ns),
      });
    }
    const resources = /^\/apis\/rabbitmq\.com\/v1beta1(?:\/namespaces\/[^/]+)?\/([a-z]+)$/.exec(
      path,
    );
    if (resources) {
      const found = topology[resources[1]!];
      if (found === undefined) {
        return send(404, { message: 'the server could not find the requested resource' });
      }
      return typeof found === 'number'
        ? send(found, { message: 'forbidden' })
        : send(200, { items: found });
    }
    if (path === '/api/v1/namespaces/messaging/secrets/orders-default-user') {
      return send(200, { data: { username: b64('default_user_x'), password: b64('s3cret') } });
    }
    return send(403, { message: 'secrets is forbidden' });
  });
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => api.close(() => r())));

beforeEach(() => {
  clusters = [cluster('messaging', 'orders'), cluster('billing', 'payments')];
  listStatus = 200;
  requests = [];
  topology = {};
});

const log = { warn: () => undefined };

function discovery(registry: ConnectionRegistry, namespaces: string[] = []) {
  return new KubernetesDiscovery(
    new KubeApi({ url: apiUrl, tokenFile }),
    registry,
    {
      namespaces,
      defaults: { environment: 'other', readOnly: true },
      credentials: true,
      intervalMs: 60_000,
    },
    log,
  );
}

describe('KubernetesDiscovery', () => {
  it('offers each cluster with a readable default user as a read-only connection', async () => {
    const registry = new ConnectionRegistry([], { allowEdit: true });
    const d = discovery(registry);
    await d.refresh();
    expect(registry.list()).toEqual([
      expect.objectContaining({
        id: 'k8s-messaging-orders',
        name: 'orders (messaging)',
        managementUrl: 'http://orders.messaging.svc:15672',
        amqpUrl: 'amqp://orders.messaging.svc:5672',
        source: 'kubernetes',
        readOnly: true,
        auth: { type: 'basic', username: 'default_user_x' },
      }),
    ]);
    expect(JSON.stringify(registry.list())).not.toContain('s3cret');
    expect(d.status()).toMatchObject({
      clusters: 1,
      notes: [
        "payments (billing): rabbit-ui's service account may not read secret billing/payments-default-user",
      ],
    });
  });

  it('drops clusters that are gone and keeps the found ones when a refresh fails', async () => {
    const registry = new ConnectionRegistry([], { allowEdit: true });
    const d = discovery(registry);
    await d.refresh();
    listStatus = 403;
    await d.refresh();
    expect(registry.list().map((c) => c.id)).toEqual(['k8s-messaging-orders']);
    expect(d.status().error).toMatch(/may not list RabbitmqClusters in the cluster/);

    listStatus = 200;
    clusters = [];
    await d.refresh();
    expect(registry.list()).toEqual([]);
    expect(d.status()).toMatchObject({ clusters: 0, notes: [] });
    expect(d.status().error).toBeUndefined();
  });

  it('explains a missing Cluster Operator', async () => {
    listStatus = 404;
    const d = discovery(new ConnectionRegistry([], { allowEdit: true }), ['messaging']);
    await d.refresh();
    expect(d.status().error).toBe(
      'No RabbitmqCluster resource in namespace "messaging" – is the RabbitMQ Cluster Operator installed?',
    );
  });

  it('lists only the configured namespaces', async () => {
    const registry = new ConnectionRegistry([], { allowEdit: true });
    await discovery(registry, ['messaging']).refresh();
    expect(requests).toContain('/apis/rabbitmq.com/v1beta1/namespaces/messaging/rabbitmqclusters');
    expect(requests).not.toContain('/apis/rabbitmq.com/v1beta1/rabbitmqclusters');
    expect(requests.some((r) => r.includes('billing'))).toBe(false);
  });

  it('never replaces a configured connection with the same id', async () => {
    const registry = new ConnectionRegistry(
      [
        {
          id: 'k8s-messaging-orders',
          name: 'Mine',
          managementUrl: 'http://elsewhere:15672',
          environment: 'prod',
          readOnly: false,
        },
      ],
      { allowEdit: true },
    );
    const d = discovery(registry);
    await d.refresh();
    expect(registry.get('k8s-messaging-orders')).toMatchObject({ name: 'Mine', source: 'config' });
    expect(d.status().notes).toContain(
      'orders (messaging): a connection "k8s-messaging-orders" exists already',
    );
  });
});

describe('Messaging Topology Operator resources', () => {
  const declared = (spec: TopologyResource['spec']): TopologyResource => ({
    metadata: { name: 'declared', namespace: 'messaging' },
    spec: { rabbitmqClusterReference: { name: 'orders' }, ...spec },
  });

  it('marks what they declare on the connection of their cluster', async () => {
    topology = {
      queues: [declared({ name: 'payments' })],
      policies: [declared({ name: 'ha', vhost: 'shop' })],
    };
    const d = discovery(new ConnectionRegistry([], { allowEdit: true }));
    await d.refresh();
    expect(d.managedObjects('k8s-messaging-orders')).toEqual([
      expect.objectContaining({ kind: 'queue', vhost: '/', name: 'payments' }),
      expect.objectContaining({ kind: 'policy', vhost: 'shop', name: 'ha' }),
    ]);
    expect(d.managedObjects('k8s-billing-payments')).toEqual([]);
    expect(d.status().notes).toHaveLength(1); // only the unreadable secret
  });

  it('says which kinds it may not list, and still finds the clusters', async () => {
    topology = { queues: 403, exchanges: 403, bindings: [] };
    const registry = new ConnectionRegistry([], { allowEdit: true });
    const d = discovery(registry);
    await d.refresh();
    expect(registry.list()).toHaveLength(1);
    expect(d.status().notes).toContain(
      "rabbit-ui's service account may not list queues, exchanges.rabbitmq.com – objects they declare are not marked as managed by Kubernetes",
    );
  });
});

describe('discovered connections over HTTP', () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    topology = {
      queues: [
        {
          metadata: { name: 'payments-queue', namespace: 'messaging' },
          spec: { name: 'payments', rabbitmqClusterReference: { name: 'orders' } },
        },
      ],
    };
    const dir = mkdtempSync(join(tmpdir(), 'rabbit-ui-k8s-config-'));
    const file = join(dir, 'config.yaml');
    writeFileSync(
      file,
      `kubernetes:\n  discovery:\n    enabled: true\n    apiUrl: ${apiUrl}\n    tokenFile: ${tokenFile}\n`,
    );
    app = await buildApp({
      config: loadConfig({ configPath: file, env: { RABBIT_UI_STATIC_DIR: '/none' } }),
      logger: false,
    });
  });
  afterEach(() => app.close());

  it('are there when the server starts, cannot be edited and stay out of exports', async () => {
    const list = await app.inject('/api/connections');
    expect(list.json()).toEqual([
      expect.objectContaining({ id: 'k8s-messaging-orders', source: 'kubernetes' }),
    ]);
    const status = await app.inject('/api/kubernetes-discovery');
    expect(status.json()).toMatchObject({ enabled: true, clusters: 1 });

    const removed = await app.inject({
      method: 'DELETE',
      url: '/api/connections/k8s-messaging-orders',
    });
    expect(removed.statusCode).toBe(403);
    expect(removed.json().message).toMatch(/discovered in Kubernetes/);

    const exported = await app.inject('/api/connections/export');
    expect(exported.body).not.toContain('k8s-messaging-orders');
  });

  it('lists the objects the Topology Operator declares on a connection', async () => {
    const objects = await app.inject('/api/connections/k8s-messaging-orders/kubernetes-objects');
    expect(objects.json()).toEqual([
      {
        kind: 'queue',
        vhost: '/',
        name: 'payments',
        resource: { kind: 'Queue', namespace: 'messaging', name: 'payments-queue' },
      },
    ]);
    const unknown = await app.inject('/api/connections/nope/kubernetes-objects');
    expect(unknown.statusCode).toBe(404);
  });
});
