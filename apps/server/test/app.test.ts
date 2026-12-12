import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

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
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => broker.close(() => resolve())));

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
    const server = await app({ RABBIT_UI_READ_ONLY: '1' });
    expect((await server.inject('/healthz')).json()).toEqual({ status: 'ok' });
    expect((await server.inject('/api/meta')).json()).toMatchObject({
      name: 'rabbit-ui',
      readOnly: true,
    });
  });

  it('writes its log to a file and offers to reveal it only when the desktop app asks', async () => {
    const logFile = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-log-')), 'server.log');
    let revealed = 0;
    const config = loadConfig({
      env: {
        RABBIT_UI_MANAGEMENT_URL: brokerUrl,
        RABBIT_UI_USERNAME: 'admin',
        RABBIT_UI_PASSWORD: 'admin',
        RABBIT_UI_STATIC_DIR: '/nonexistent',
      },
    });
    const server = await buildApp({ config, logFile, revealLogFile: () => revealed++ });
    expect((await server.inject('/api/meta')).json()).toMatchObject({
      logFile,
      canRevealLogFile: true,
    });
    const res = await server.inject({ method: 'POST', url: '/api/log-file/reveal' });
    expect(res.statusCode).toBe(204);
    expect(revealed).toBe(1);
    await server.close();
    expect(readFileSync(logFile, 'utf8')).toContain('/api/meta');

    const plain = await app();
    expect((await plain.inject('/api/meta')).json()).not.toHaveProperty('logFile');
    expect((await plain.inject({ method: 'POST', url: '/api/log-file/reveal' })).statusCode).toBe(
      404,
    );
  });

  it('lists connections without secrets', async () => {
    const server = await app();
    const res = await server.inject('/api/connections');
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
    const server = await app();
    const res = await server.inject('/api/connections/default/queues?vhost=%2F');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([{ name: 'q', vhost: '/' }]);
  });

  it('returns capabilities', async () => {
    const server = await app();
    const res = await server.inject('/api/connections/default/capabilities');
    expect(res.json()).toMatchObject({ broker: { version: '4.1.0' }, user: { name: 'admin' } });
  });

  it('maps broker errors to problem documents', async () => {
    const server = await app();
    const res = await server.inject('/api/connections/default/exchanges?vhost=nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found', upstreamStatus: 404 });
    expect((await server.inject('/api/connections/missing/overview')).statusCode).toBe(404);
  });

  it('tests unsaved connections and explains failures', async () => {
    const server = await app();
    const ok = await server.inject({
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

    const bad = await server.inject({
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
    const server = await app();
    const res = await server.inject({
      method: 'POST',
      url: '/api/connections',
      payload: { name: '' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation' });
  });

  it('adds, updates and removes UI connections and persists them with 0600', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-data-'));
    const server = await app({ RABBIT_UI_DATA_DIR: dataDir });
    const payload = {
      name: 'Staging',
      managementUrl: brokerUrl,
      environment: 'staging',
      auth: { type: 'basic', username: 'admin', password: 'admin' },
    };
    const created = await server.inject({ method: 'POST', url: '/api/connections', payload });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: 'staging', source: 'user' });

    const file = join(dataDir, 'connections.json');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))[0]).toMatchObject({
      id: 'staging',
      password: 'admin',
    });

    // Update without password keeps the stored one.
    const updated = await server.inject({
      method: 'PUT',
      url: '/api/connections/staging',
      payload: { ...payload, name: 'Staging EU', auth: { type: 'basic', username: 'admin' } },
    });
    expect(updated.json()).toMatchObject({ name: 'Staging EU' });
    expect((await server.inject('/api/connections/staging/overview')).statusCode).toBe(200);

    // Survives a restart.
    const restarted = await app({ RABBIT_UI_DATA_DIR: dataDir });
    expect((await restarted.inject('/api/connections')).json()).toHaveLength(2);

    expect(
      (await server.inject({ method: 'DELETE', url: '/api/connections/staging' })).statusCode,
    ).toBe(204);
    expect(
      (await server.inject({ method: 'DELETE', url: '/api/connections/default' })).statusCode,
    ).toBe(403);
  });

  it('never sends a saved password to an address it was not given for', async () => {
    const seen: string[] = [];
    const spy = createServer((req, res) => {
      seen.push(req.headers.authorization ?? '');
      res.statusCode = 401;
      res.end('{}');
    });
    await new Promise<void>((resolve) => spy.listen(0, '127.0.0.1', resolve));
    const spyUrl = `http://127.0.0.1:${(spy.address() as AddressInfo).port}`;
    try {
      const server = await app({
        RABBIT_UI_DATA_DIR: mkdtempSync(join(tmpdir(), 'rabbit-ui-data-')),
      });
      const payload = {
        name: 'Staging',
        managementUrl: brokerUrl,
        auth: { type: 'basic', username: 'admin', password: 'admin' },
      };
      await server.inject({ method: 'POST', url: '/api/connections', payload });
      const withoutPassword = { ...payload, auth: { type: 'basic', username: 'admin' } };

      const tested = await server.inject({
        method: 'POST',
        url: '/api/connections/test',
        payload: { ...withoutPassword, id: 'staging', managementUrl: spyUrl },
      });
      expect(tested.json()).toMatchObject({ ok: false, problem: { error: 'validation' } });
      for (const change of [{ managementUrl: spyUrl }, { amqpUrl: 'amqp://elsewhere:5672' }]) {
        const moved = await server.inject({
          method: 'PUT',
          url: '/api/connections/staging',
          payload: { ...withoutPassword, ...change },
        });
        expect(moved.statusCode).toBe(400);
        expect(moved.json<{ message: string }>().message).toMatch(/enter the password again/);
      }
      expect(seen.filter((host) => host !== '')).toEqual([]);

      const movedWithPassword = await server.inject({
        method: 'PUT',
        url: '/api/connections/staging',
        payload: { ...payload, managementUrl: brokerUrl.replace('127.0.0.1', 'localhost') },
      });
      expect(movedWithPassword.statusCode).toBe(200);
    } finally {
      await new Promise<void>((resolve) => spy.close(() => resolve()));
    }
  });

  it('sends the brotli copy of a built asset to a browser that accepts it, the file otherwise', async () => {
    const ui = mkdtempSync(join(tmpdir(), 'rabbit-ui-static-'));
    const script = 'console.log("rabbit-ui");'.repeat(100);
    writeFileSync(join(ui, 'index.html'), '<!doctype html><title>rabbit-ui</title>');
    writeFileSync(join(ui, 'app.js'), script);
    writeFileSync(join(ui, 'app.js.br'), brotliCompressSync(script));
    const server = await app({ RABBIT_UI_STATIC_DIR: ui });

    const compressed = await server.inject({
      url: '/app.js',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    expect(compressed.headers['content-encoding']).toBe('br');
    expect(compressed.headers.vary).toMatch(/accept-encoding/i);
    expect(compressed.rawPayload.length).toBeLessThan(script.length);

    const plain = await server.inject({ url: '/app.js' });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body).toBe(script);
  });

  it('refuses edits when disabled', async () => {
    const server = await app({ RABBIT_UI_ALLOW_CONNECTION_EDIT: 'false' });
    const res = await server.inject({
      method: 'POST',
      url: '/api/connections',
      payload: { name: 'x', managementUrl: brokerUrl, auth: { type: 'none' } },
    });
    expect(res.statusCode).toBe(403);
  });
  it('keeps the Prometheus URLs of a UI connection and exports them', async () => {
    const server = await app({
      RABBIT_UI_DATA_DIR: mkdtempSync(join(tmpdir(), 'rabbit-ui-data-')),
    });
    const payload = {
      name: 'Metrics',
      managementUrl: brokerUrl,
      auth: { type: 'none' },
      prometheusUrls: ['http://mq-1:15692', 'http://mq-2:15692/metrics'],
    };
    const created = await server.inject({ method: 'POST', url: '/api/connections', payload });
    expect(created.json()).toMatchObject({ prometheusUrls: payload.prometheusUrls });
    const exported = (await server.inject('/api/connections/export')).json<{
      connections: { id: string; prometheusUrls?: string[] }[];
    }>();
    expect(
      exported.connections.find((connection) => connection.id === 'metrics')?.prometheusUrls,
    ).toEqual(payload.prometheusUrls);

    const withPassword = await server.inject({
      method: 'POST',
      url: '/api/connections',
      payload: { ...payload, name: 'Leaky', prometheusUrls: ['http://admin:admin@mq-1:15692'] },
    });
    expect(withPassword.statusCode).toBe(400);
  });

  it('keeps the Prometheus server password out of responses and exports', async () => {
    const instance = await app({
      RABBIT_UI_DATA_DIR: mkdtempSync(join(tmpdir(), 'rabbit-ui-data-')),
    });
    const server = {
      url: 'http://prometheus:9090',
      selector: 'rabbitmq_cluster="prod"',
      auth: { type: 'basic', username: 'reader', password: 'prom-secret' },
    };
    const payload = { name: 'Scraped', managementUrl: brokerUrl, auth: { type: 'none' } };
    const created = await instance.inject({
      method: 'POST',
      url: '/api/connections',
      payload: { ...payload, prometheusServer: server },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      prometheusServer: { ...server, auth: { type: 'basic', username: 'reader' } },
    });
    expect(created.body).not.toContain('prom-secret');
    const exported = await instance.inject('/api/connections/export');
    expect(exported.body).toContain('rabbitmq_cluster');
    expect(exported.body).not.toContain('prom-secret');
  });

  it('keeps the saved Prometheus password only for the same server', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-data-'));
    const server = await app({ RABBIT_UI_DATA_DIR: dataDir });
    const auth = { type: 'basic', username: 'reader' };
    const connection = (url: string, password?: string) => ({
      name: 'Scraped',
      managementUrl: brokerUrl,
      auth: { type: 'none' },
      prometheusServer: { url, auth: { ...auth, ...(password && { password }) } },
    });
    await server.inject({
      method: 'POST',
      url: '/api/connections',
      payload: connection('http://prometheus:9090', 'prom-secret'),
    });
    const samePlace = await server.inject({
      method: 'PUT',
      url: '/api/connections/scraped',
      payload: connection('http://prometheus:9090/prefix'),
    });
    expect(samePlace.statusCode).toBe(200);
    const saved = readFileSync(join(dataDir, 'connections.json'), 'utf8');
    expect(saved).toContain('prom-secret');

    const elsewhere = await server.inject({
      method: 'PUT',
      url: '/api/connections/scraped',
      payload: connection('http://attacker.example:9090'),
    });
    expect(elsewhere.statusCode).toBe(400);
    expect(elsewhere.json<{ message: string }>().message).toMatch(
      /enter its password or token again/,
    );
  });

  it('exports every connection without a secret in it', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-data-'));
    const server = await app({
      RABBIT_UI_DATA_DIR: dataDir,
      RABBIT_UI_AMQP_URL: 'amqp://admin:amqp-secret@127.0.0.1:5672',
    });
    // the client reads the TLS files when it is built; their content does not matter here
    for (const name of ['ca.pem', 'client.pem', 'client.key']) {
      writeFileSync(join(dataDir, name), '');
    }
    const created = await server.inject({
      method: 'POST',
      url: '/api/connections',
      payload: {
        name: 'Token broker',
        managementUrl: 'https://user:url-secret@rabbit.example.com',
        auth: { type: 'bearer', token: 'token-secret' },
        tls: {
          caFile: join(dataDir, 'ca.pem'),
          certFile: join(dataDir, 'client.pem'),
          keyFile: join(dataDir, 'client.key'),
        },
      },
    });
    expect(created.json()).toMatchObject({ id: 'token-broker' });
    const res = await server.inject('/api/connections/export');
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toMatch(/password|amqp-secret|url-secret|token-secret|client\.key/);
    expect(res.json()).toMatchObject({
      format: 'rabbit-ui/connections',
      version: 1,
      connections: [
        {
          id: 'default',
          auth: { type: 'basic', username: 'admin' },
          amqpUrl: 'amqp://127.0.0.1:5672',
        },
        {
          id: 'token-broker',
          managementUrl: 'https://rabbit.example.com/',
          auth: { type: 'bearer' },
          tls: { caFile: join(dataDir, 'ca.pem') },
        },
      ],
    });
  });

  it('imports an export file, skipping taken ids and invalid entries', async () => {
    const server = await app();
    const file = (await server.inject('/api/connections/export')).json();
    const res = await server.inject({
      method: 'POST',
      url: '/api/connections/import',
      payload: {
        ...file,
        connections: [
          ...file.connections,
          { name: 'Staging', managementUrl: brokerUrl, auth: { type: 'basic', username: 'u' } },
          { name: 'Broken', managementUrl: 'not a url', auth: { type: 'none' } },
        ],
      },
    });
    expect(res.json()).toEqual({
      added: ['Staging'],
      skipped: [
        { name: 'RabbitMQ', reason: 'a connection "default" exists already' },
        { name: 'Broken', reason: expect.any(String) },
      ],
    });
    expect((await server.inject('/api/connections')).json()).toContainEqual(
      expect.objectContaining({ id: 'staging', source: 'user' }),
    );
  });

  it('refuses files that are not a connections export, or too large', async () => {
    const server = await app();
    const post = (payload: object) =>
      server.inject({ method: 'POST', url: '/api/connections/import', payload });
    expect((await post({ connections: [] })).statusCode).toBe(400);
    expect(
      (await post({ format: 'rabbit-ui/connections', version: 2, connections: [] })).json(),
    ).toMatchObject({
      error: 'validation',
      details: [{ path: 'version', message: expect.stringContaining('newer') }],
    });
    const many = Array.from({ length: 501 }, (_, index) => ({
      name: `c${index}`,
      managementUrl: brokerUrl,
      auth: { type: 'none' },
    }));
    expect(
      (await post({ format: 'rabbit-ui/connections', version: 1, connections: many })).statusCode,
    ).toBe(400);
  });

  it('reports how saved connections keep their secrets', async () => {
    expect((await (await app()).inject('/api/meta')).json()).not.toHaveProperty('secretStorage');
    const saving = await app({ RABBIT_UI_DATA_DIR: mkdtempSync(join(tmpdir(), 'rabbit-ui-')) });
    expect((await saving.inject('/api/meta')).json()).toMatchObject({ secretStorage: 'file' });
  });
});
