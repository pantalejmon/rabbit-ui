import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';

/** Minimal stand-in for the RabbitMQ management API. */
let broker: Server;
let brokerUrl: string;

beforeAll(async () => {
  broker = createServer((req, res) => {
    const auth = req.headers.authorization ?? '';
    const user = Buffer.from(auth.replace('Basic ', ''), 'base64').toString();
    res.setHeader('content-type', 'application/json');
    if (user !== 'admin:admin') {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: 'not_authorized', reason: 'Not_Authorized' }));
    }
    const routes: Record<string, unknown> = {
      '/api/overview': {
        rabbitmq_version: '4.1.0',
        management_version: '4.1.0',
        cluster_name: 'fake',
        node: 'rabbit@fake',
        exchange_types: [{ name: 'topic' }],
      },
      '/api/whoami': { name: 'admin', tags: ['administrator'] },
      '/api/nodes': [
        { name: 'rabbit@fake', running: true, enabled_plugins: ['rabbitmq_management'] },
      ],
      '/api/queues/%2F': [{ name: 'q', vhost: '/' }],
    };
    const body = routes[req.url!.split('?')[0]!];
    if (body === undefined) {
      res.statusCode = 404;
      return res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
    }
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((r) => broker.listen(0, '127.0.0.1', r));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((r) => broker.close(() => r())));

async function app(env: Record<string, string> = {}): Promise<FastifyInstance> {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: brokerUrl,
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/nonexistent',
      ...env,
    },
  });
  return buildApp({ config, logger: false });
}

describe('server', () => {
  it('reports meta and health', async () => {
    const a = await app({ RABBIT_UI_READ_ONLY: '1' });
    expect((await a.inject('/healthz')).json()).toEqual({ status: 'ok' });
    expect((await a.inject('/api/meta')).json()).toMatchObject({
      name: 'rabbit-ui',
      readOnly: true,
    });
  });

  it('lists connections without secrets', async () => {
    const a = await app();
    const res = await a.inject('/api/connections');
    expect(res.json()).toEqual([
      expect.objectContaining({
        id: 'default',
        source: 'config',
        auth: { type: 'basic', username: 'admin' },
      }),
    ]);
    expect(res.body).not.toContain('"password"');
  });

  it('proxies broker reads with encoded vhosts', async () => {
    const a = await app();
    const res = await a.inject('/api/connections/default/queues?vhost=%2F');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([{ name: 'q', vhost: '/' }]);
  });

  it('returns capabilities', async () => {
    const a = await app();
    const res = await a.inject('/api/connections/default/capabilities');
    expect(res.json()).toMatchObject({ broker: { version: '4.1.0' }, user: { name: 'admin' } });
  });

  it('maps broker errors to problem documents', async () => {
    const a = await app();
    const res = await a.inject('/api/connections/default/exchanges?vhost=nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found', upstreamStatus: 404 });
    expect((await a.inject('/api/connections/missing/overview')).statusCode).toBe(404);
  });

  it('tests unsaved connections and explains failures', async () => {
    const a = await app();
    const ok = await a.inject({
      method: 'POST',
      url: '/api/connections/test',
      payload: {
        name: 'x',
        managementUrl: brokerUrl,
        auth: { type: 'basic', username: 'admin', password: 'admin' },
      },
    });
    expect(ok.json()).toMatchObject({
      ok: true,
      capabilities: { broker: { clusterName: 'fake' } },
    });

    const bad = await a.inject({
      method: 'POST',
      url: '/api/connections/test',
      payload: {
        name: 'x',
        managementUrl: brokerUrl,
        auth: { type: 'basic', username: 'admin', password: 'no' },
      },
    });
    expect(bad.json()).toMatchObject({ ok: false, problem: { error: 'unauthorized' } });
  });

  it('validates input', async () => {
    const a = await app();
    const res = await a.inject({ method: 'POST', url: '/api/connections', payload: { name: '' } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation' });
  });

  it('adds, updates and removes UI connections and persists them with 0600', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-data-'));
    const a = await app({ RABBIT_UI_DATA_DIR: dataDir });
    const payload = {
      name: 'Staging',
      managementUrl: brokerUrl,
      environment: 'staging',
      auth: { type: 'basic', username: 'admin', password: 'admin' },
    };
    const created = await a.inject({ method: 'POST', url: '/api/connections', payload });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: 'staging', source: 'user' });

    const file = join(dataDir, 'connections.json');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))[0]).toMatchObject({
      id: 'staging',
      password: 'admin',
    });

    // Update without password keeps the stored one.
    const updated = await a.inject({
      method: 'PUT',
      url: '/api/connections/staging',
      payload: { ...payload, name: 'Staging EU', auth: { type: 'basic', username: 'admin' } },
    });
    expect(updated.json()).toMatchObject({ name: 'Staging EU' });
    expect((await a.inject('/api/connections/staging/overview')).statusCode).toBe(200);

    // Survives a restart.
    const b = await app({ RABBIT_UI_DATA_DIR: dataDir });
    expect((await b.inject('/api/connections')).json()).toHaveLength(2);

    expect((await a.inject({ method: 'DELETE', url: '/api/connections/staging' })).statusCode).toBe(
      204,
    );
    expect((await a.inject({ method: 'DELETE', url: '/api/connections/default' })).statusCode).toBe(
      403,
    );
  });

  it('refuses edits when disabled', async () => {
    const a = await app({ RABBIT_UI_ALLOW_CONNECTION_EDIT: 'false' });
    const res = await a.inject({
      method: 'POST',
      url: '/api/connections',
      payload: { name: 'x', managementUrl: brokerUrl, auth: { type: 'none' } },
    });
    expect(res.statusCode).toBe(403);
  });
});
