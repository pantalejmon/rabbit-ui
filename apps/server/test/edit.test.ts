import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const calls: Array<{ method: string; url: string; body: unknown }> = [];
const existing = new Set(['/api/exchanges/v/taken']);
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  broker = createServer(async (req, res) => {
    const body = await new Promise<string>((resolve) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => resolve(body));
    });
    calls.push({ method: req.method!, url: req.url!, body: body ? JSON.parse(body) : undefined });
    res.setHeader('content-type', 'application/json');
    const path = req.url!.split('?')[0]!;
    if (req.method === 'GET' && existing.has(path)) {
      return res.end(JSON.stringify({ name: 'taken' }));
    }
    if (req.method === 'GET' && path === '/api/bindings/v/e/orders/q/q') {
      return res.end(
        JSON.stringify([
          {
            source: 'orders',
            vhost: 'v',
            destination: 'q',
            destination_type: 'queue',
            routing_key: 'order.*',
            arguments: { b: 2, a: 1 },
            properties_key: 'order.*~abc',
          },
        ]),
      );
    }
    if (req.method === 'GET' && path === '/api/exchanges/v') {
      return res.end('[]');
    }
    if (req.method === 'GET' && path === '/api/definitions/v') {
      // per-vhost export: no vhost field
      return res.end(
        JSON.stringify({
          queues: [
            {
              name: 'q',
              durable: true,
              auto_delete: false,
              arguments: { 'x-queue-type': 'quorum' },
            },
          ],
        }),
      );
    }
    if (req.method === 'GET') {
      res.statusCode = 404;
      return res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
    }
    res.statusCode = req.method === 'DELETE' ? 204 : 201;
    res.end();
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});
beforeEach(() => {
  calls.length = 0;
});
afterEach(async () => {
  await app?.close();
  app = undefined;
});
afterAll(() => new Promise<void>((resolve) => broker.close(() => resolve())));

async function start(env: Record<string, string> = {}) {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: brokerUrl,
      RABBIT_UI_USERNAME: 'a',
      RABBIT_UI_PASSWORD: 'a',
      RABBIT_UI_STATIC_DIR: '/none',
      ...env,
    },
  });
  app = await buildApp({ config, logger: false });
  return app;
}
const base = '/api/connections/default';
const writes = () => calls.filter((call) => call.method !== 'GET');

describe('edit routes', () => {
  it('creates exchanges and refuses existing ones', async () => {
    const server = await start();
    const ok = await server.inject({
      method: 'PUT',
      url: `${base}/exchanges/v/new.x`,
      payload: { type: 'topic' },
    });
    expect(ok.statusCode).toBe(201);
    expect(writes()[0]).toMatchObject({
      method: 'PUT',
      url: '/api/exchanges/v/new.x',
      body: { type: 'topic', durable: true },
    });
    const dup = await server.inject({
      method: 'PUT',
      url: `${base}/exchanges/v/taken`,
      payload: { type: 'topic' },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('validates queues before touching the broker and sets x-queue-type', async () => {
    const server = await start();
    const bad = await server.inject({
      method: 'PUT',
      url: `${base}/queues/v/amq.q`,
      payload: { type: 'quorum', durable: false },
    });
    expect(bad.statusCode).toBe(400);
    expect(writes()).toHaveLength(0);
    await server.inject({
      method: 'PUT',
      url: `${base}/queues/v/q1`,
      payload: { type: 'quorum', arguments: { 'x-delivery-limit': 3 } },
    });
    expect(writes()[0]!.body).toEqual({
      durable: true,
      auto_delete: false,
      arguments: { 'x-delivery-limit': 3, 'x-queue-type': 'quorum' },
    });
  });

  it('deletes bindings by their encoded properties key without double encoding', async () => {
    const server = await start();
    const searchParams = new URLSearchParams({
      vhost: '/',
      source: 'orders',
      destinationType: 'queue',
      destination: 'q',
      propertiesKey: 'a.%23',
    });
    expect(
      (await server.inject({ method: 'DELETE', url: `${base}/bindings?${searchParams}` }))
        .statusCode,
    ).toBe(204);
    expect(writes()[0]!.url).toBe('/api/bindings/%2F/e/orders/q/q/a.%23');
  });

  describe('replacing a binding', () => {
    const ref = { vhost: 'v', source: 'orders', destinationType: 'queue', destination: 'q' };
    const replace = (payload: Record<string, unknown>, env?: Record<string, string>) =>
      start(env).then((server) =>
        server.inject({ method: 'PUT', url: `${base}/bindings`, payload: { ...ref, ...payload } }),
      );

    it('adds the new binding first, then removes the old one', async () => {
      const res = await replace({ propertiesKey: 'order.*~abc', routingKey: 'order.#' });
      expect(res.statusCode).toBe(204);
      expect(writes().map((call) => [call.method, call.url, call.body])).toEqual([
        ['POST', '/api/bindings/v/e/orders/q/q', { routing_key: 'order.#', arguments: {} }],
        ['DELETE', '/api/bindings/v/e/orders/q/q/order.*~abc', undefined],
      ]);
    });

    it('changes nothing when key and arguments stay the same, whatever their order', async () => {
      const res = await replace({
        propertiesKey: 'order.*~abc',
        routingKey: 'order.*',
        arguments: { a: 1, b: 2 },
      });
      expect(res.statusCode).toBe(204);
      expect(writes()).toEqual([]);
    });

    it('says when the binding no longer exists, and writes nothing', async () => {
      const res = await replace({ propertiesKey: 'gone', routingKey: 'x' });
      expect(res.statusCode).toBe(404);
      expect(writes()).toEqual([]);
    });

    it('writes nothing on a read-only server', async () => {
      const res = await replace(
        { propertiesKey: 'order.*~abc', routingKey: 'x' },
        { RABBIT_UI_READ_ONLY: 'true' },
      );
      expect(res.statusCode).toBe(403);
      expect(writes()).toEqual([]);
    });
  });

  it('refuses to bind the default exchange', async () => {
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/bindings`,
      payload: { vhost: 'v', source: '', destinationType: 'queue', destination: 'q' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('validates policy regexes and supports operator policies', async () => {
    const server = await start();
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: `${base}/policies/v/p`,
          payload: { pattern: '(', definition: {} },
        })
      ).statusCode,
    ).toBe(400);
    await server.inject({
      method: 'PUT',
      url: `${base}/policies/v/p?operator=1`,
      payload: { pattern: '^a', definition: { 'max-length': 5 } },
    });
    expect(writes()[0]!.url).toBe('/api/operator-policies/v/p');
  });

  it('previews per-vhost definitions against a per-vhost export', async () => {
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/definitions/preview`,
      payload: {
        vhost: 'v',
        definitions: {
          queues: [
            {
              name: 'q',
              vhost: 'v',
              durable: true,
              auto_delete: false,
              arguments: { 'x-queue-type': 'classic' },
            },
          ],
        },
      },
    });
    expect(res.json().items[0]).toMatchObject({ kind: 'queue', status: 'conflict' });
  });

  it('enforces read-only for every write', async () => {
    const server = await start({ RABBIT_UI_READ_ONLY: 'true' });
    const attempts = [
      server.inject({ method: 'PUT', url: `${base}/exchanges/v/x`, payload: { type: 'topic' } }),
      server.inject({ method: 'DELETE', url: `${base}/queues/v/q` }),
      server.inject({ method: 'DELETE', url: `${base}/queues/v/q/contents` }),
      server.inject({
        method: 'PUT',
        url: `${base}/policies/v/p`,
        payload: { pattern: '^a', definition: {} },
      }),
      server.inject({
        method: 'POST',
        url: `${base}/definitions/import`,
        payload: { definitions: { queues: [{ name: 'q', vhost: 'v' }] } },
      }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(403);
    }
    expect(writes()).toHaveLength(0);
  });
});
