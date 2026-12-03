import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_PEEK_COUNT, MAX_PUBLISH_BATCH } from '@rabbit-ui/core/messages/contract';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';

const calls: Array<{ method: string; url: string; body: unknown }> = [];
/** Routing key that makes the fake broker answer 500, to test a run that stops halfway. */
const FAILING_KEY = 'boom';
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

const QUEUES: Record<string, object> = {
  '/api/queues/v/orders': { name: 'orders', type: 'quorum' },
  '/api/queues/v/audit': { name: 'audit', type: 'stream' },
};

beforeAll(async () => {
  broker = createServer(async (req, res) => {
    const raw = await new Promise<string>((r) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => r(b));
    });
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
    calls.push({ method: req.method!, url: req.url!, body });
    res.setHeader('content-type', 'application/json');
    const path = req.url!.split('?')[0]!;
    if (req.method === 'GET') {
      const queue = QUEUES[path];
      res.statusCode = queue ? 200 : 404;
      return res.end(JSON.stringify(queue ?? { error: 'not_found', reason: 'Not Found' }));
    }
    if (path.endsWith('/publish')) {
      if (body?.routing_key === FAILING_KEY) {
        res.statusCode = 500;
        return res.end(JSON.stringify({ error: 'internal_error', reason: 'boom' }));
      }
      return res.end(JSON.stringify({ routed: body?.routing_key !== 'nowhere' }));
    }
    if (path.endsWith('/get')) {
      return res.end(
        JSON.stringify([
          {
            payload_bytes: 2,
            redelivered: false,
            exchange: '',
            routing_key: 'orders',
            message_count: 0,
            properties: [],
            payload: 'hi',
            payload_encoding: 'string',
          },
        ]),
      );
    }
    res.statusCode = 404;
    res.end('{}');
  });
  await new Promise<void>((r) => broker.listen(0, '127.0.0.1', r));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});
beforeEach(() => {
  calls.length = 0;
});
afterEach(async () => {
  await app?.close();
  app = undefined;
});
afterAll(() => new Promise<void>((r) => broker.close(() => r())));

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
const base = '/api/connections/default/messages';
const brokerWrites = () => calls.filter((c) => c.method !== 'GET');
const message = (routingKey: string) => ({
  properties: { delivery_mode: 2 },
  routing_key: routingKey,
  payload: '{}',
  payload_encoding: 'string',
});
const publish = (a: FastifyInstance, payload: object) =>
  a.inject({ method: 'POST', url: `${base}/publish`, payload });
const peek = (a: FastifyInstance, payload: object) =>
  a.inject({ method: 'POST', url: `${base}/peek`, payload });

describe('publish', () => {
  it('publishes in order and reports which messages no queue received', async () => {
    const res = await publish(await start(), {
      vhost: 'v',
      exchange: 'orders',
      messages: [message('a'), message('nowhere'), message('b')],
    });
    expect(res.json()).toEqual({ published: 3, routed: 2, unrouted: [1] });
    expect(brokerWrites().map((c) => (c.body as { routing_key: string }).routing_key)).toEqual([
      'a',
      'nowhere',
      'b',
    ]);
  });

  it('addresses the default exchange as amq.default', async () => {
    await publish(await start(), { vhost: '/', exchange: '', messages: [message('q')] });
    expect(brokerWrites()[0]!.url).toBe('/api/exchanges/%2F/amq.default/publish');
  });

  it('stops at the first failure and says how many were published', async () => {
    const res = await publish(await start(), {
      vhost: 'v',
      exchange: 'x',
      messages: [message('a'), message(FAILING_KEY), message('c')],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ published: 1, failed: { index: 1 } });
    expect(brokerWrites()).toHaveLength(2);
  });

  it('fails as a whole when the first message fails', async () => {
    const res = await publish(await start(), {
      vhost: 'v',
      exchange: 'x',
      messages: [message(FAILING_KEY)],
    });
    expect(res.statusCode).toBe(502);
  });

  it('refuses to publish on a read-only connection without calling the broker', async () => {
    const res = await publish(await start({ RABBIT_UI_CONNECTION_READ_ONLY: 'true' }), {
      vhost: 'v',
      exchange: 'x',
      messages: [message('a')],
    });
    expect(res.statusCode).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('bounds the batch size and rejects unknown properties before calling the broker', async () => {
    const a = await start();
    const tooMany = Array.from({ length: MAX_PUBLISH_BATCH + 1 }, () => message('a'));
    expect((await publish(a, { vhost: 'v', exchange: 'x', messages: tooMany })).statusCode).toBe(
      400,
    );
    const unknown = { ...message('a'), properties: { delivery_mode: 2, password: 'x' } };
    expect((await publish(a, { vhost: 'v', exchange: 'x', messages: [unknown] })).statusCode).toBe(
      400,
    );
    expect(calls).toHaveLength(0);
  });
});

describe('peek', () => {
  it('requeues by default and normalises empty properties', async () => {
    const res = await peek(await start(), {
      vhost: 'v',
      queue: 'orders',
      count: 1,
      mode: 'requeue',
    });
    expect(res.json()).toMatchObject({ messages: [{ payload: 'hi', properties: {} }] });
    expect(brokerWrites()[0]).toMatchObject({
      url: '/api/queues/v/orders/get',
      body: { count: 1, ackmode: 'ack_requeue_true', encoding: 'auto', truncate: 50_000 },
    });
  });

  it('removes messages only in consume mode', async () => {
    await peek(await start(), { vhost: 'v', queue: 'orders', count: 2, mode: 'consume' });
    expect(brokerWrites()[0]!.body).toMatchObject({ ackmode: 'ack_requeue_false' });
  });

  it('refuses streams with a pointer to the stream reader', async () => {
    const res = await peek(await start(), {
      vhost: 'v',
      queue: 'audit',
      count: 1,
      mode: 'requeue',
    });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toMatch(/stream reader/);
    expect(brokerWrites()).toHaveLength(0);
  });

  it('answers 404 for a queue that does not exist', async () => {
    const res = await peek(await start(), { vhost: 'v', queue: 'gone', count: 1, mode: 'requeue' });
    expect(res.statusCode).toBe(404);
  });

  it('counts peeking as a write: read-only connections cannot do it', async () => {
    const res = await peek(await start({ RABBIT_UI_READ_ONLY: 'true' }), {
      vhost: 'v',
      queue: 'orders',
      count: 1,
      mode: 'requeue',
    });
    expect(res.statusCode).toBe(403);
    expect(brokerWrites()).toHaveLength(0);
  });

  it('bounds the count', async () => {
    const res = await peek(await start(), {
      vhost: 'v',
      queue: 'orders',
      count: MAX_PEEK_COUNT + 1,
      mode: 'requeue',
    });
    expect(res.statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
