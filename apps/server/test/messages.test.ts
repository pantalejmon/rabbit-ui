import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_PEEK_COUNT,
  MAX_PUBLISH_BATCH,
  MAX_STREAM_READ_COUNT,
} from '@rabbit-ui/core/messages/contract.constants';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const calls: Array<{ method: string; url: string; body: unknown }> = [];
/** Routing key that makes the fake broker answer 500, to test a run that stops halfway. */
const FAILING_KEY = 'boom';
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

/** Plugins the fake broker reports; tests switch the shovel plugin off. */
let plugins = ['rabbitmq_management', 'rabbitmq_shovel', 'rabbitmq_shovel_management'];

/** GET answers of the fake broker, by path. */
const RESOURCES: Record<string, () => object> = {
  '/api/queues/v/orders': () => ({ name: 'orders', type: 'quorum', messages_ready: 4 }),
  '/api/queues/v/orders.dlq': () => ({ name: 'orders.dlq', type: 'classic', messages_ready: 2 }),
  '/api/queues/v/audit': () => ({ name: 'audit', type: 'stream' }),
  '/api/overview': () => ({ rabbitmq_version: '4.4.0', management_version: '4.4.0', node: 'n' }),
  '/api/whoami': () => ({ name: 'a', tags: ['administrator'] }),
  '/api/nodes': () => [{ name: 'n', enabled_plugins: plugins }],
};

beforeAll(async () => {
  broker = createServer(async (req, res) => {
    const raw = await new Promise<string>((resolve) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => resolve(body));
    });
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
    calls.push({ method: req.method!, url: req.url!, body });
    res.setHeader('content-type', 'application/json');
    const path = req.url!.split('?')[0]!;
    if (req.method === 'GET') {
      const resource = RESOURCES[path]?.();
      res.statusCode = resource ? 200 : 404;
      return res.end(JSON.stringify(resource ?? { error: 'not_found', reason: 'Not Found' }));
    }
    if (req.method === 'PUT' && path.startsWith('/api/parameters/shovel/')) {
      res.statusCode = 201;
      return res.end();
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
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});
beforeEach(() => {
  calls.length = 0;
  plugins = ['rabbitmq_management', 'rabbitmq_shovel', 'rabbitmq_shovel_management'];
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
const base = '/api/connections/default/messages';
const brokerWrites = () => calls.filter((call) => call.method !== 'GET');
const message = (routingKey: string) => ({
  properties: { delivery_mode: 2 },
  routing_key: routingKey,
  payload: '{}',
  payload_encoding: 'string',
});
const publish = (server: FastifyInstance, payload: object) =>
  server.inject({ method: 'POST', url: `${base}/publish`, payload });
const peek = (server: FastifyInstance, payload: object) =>
  server.inject({ method: 'POST', url: `${base}/peek`, payload });

describe('publish', () => {
  it('publishes in order and reports which messages no queue received', async () => {
    const res = await publish(await start(), {
      vhost: 'v',
      exchange: 'orders',
      messages: [message('a'), message('nowhere'), message('b')],
    });
    expect(res.json()).toEqual({ published: 3, routed: 2, unrouted: [1] });
    expect(
      brokerWrites().map((call) => (call.body as { routing_key: string }).routing_key),
    ).toEqual(['a', 'nowhere', 'b']);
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
    const server = await start();
    const tooMany = Array.from({ length: MAX_PUBLISH_BATCH + 1 }, () => message('a'));
    expect(
      (await publish(server, { vhost: 'v', exchange: 'x', messages: tooMany })).statusCode,
    ).toBe(400);
    const unknown = { ...message('a'), properties: { delivery_mode: 2, password: 'x' } };
    expect(
      (await publish(server, { vhost: 'v', exchange: 'x', messages: [unknown] })).statusCode,
    ).toBe(400);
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

describe('move', () => {
  const move = (server: FastifyInstance, payload: object) =>
    server.inject({ method: 'POST', url: `${base}/move`, payload });
  const toOrders = {
    vhost: 'v',
    queue: 'orders.dlq',
    destination: { kind: 'queue', queue: 'orders' },
  };

  it('creates a self-deleting shovel between the two existing queues', async () => {
    const res = await move(await start(), toOrders);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      shovel: expect.stringMatching(/^rabbit-ui-move-orders\.dlq-\d{14}$/),
      messages: 2,
    });
    const put = brokerWrites().find((call) => call.method === 'PUT')!;
    expect(put.url).toMatch(/^\/api\/parameters\/shovel\/v\/rabbit-ui-move-orders.dlq-/);
    expect(put.body).toMatchObject({
      value: {
        'src-queue': 'orders.dlq',
        'dest-queue': 'orders',
        'src-delete-after': 'queue-length',
        'dest-predeclared': true,
      },
    });
  });

  it('refuses a destination that does not exist without creating a shovel', async () => {
    const res = await move(await start(), {
      ...toOrders,
      destination: { kind: 'queue', queue: 'gone' },
    });
    expect(res.statusCode).toBe(400);
    expect(brokerWrites()).toHaveLength(0);
  });

  it('refuses moving out of a stream and moving a queue into itself', async () => {
    const server = await start();
    expect((await move(server, { ...toOrders, queue: 'audit' })).statusCode).toBe(400);
    const self = { ...toOrders, destination: { kind: 'queue', queue: 'orders.dlq' } };
    expect((await move(server, self)).statusCode).toBe(400);
    expect(brokerWrites()).toHaveLength(0);
  });

  it('says why when the shovel plugin is not enabled', async () => {
    plugins = ['rabbitmq_management'];
    const res = await move(await start(), toOrders);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/shovel/i);
    expect(brokerWrites()).toHaveLength(0);
  });

  it('refuses to move on a read-only connection', async () => {
    const res = await move(await start({ RABBIT_UI_CONNECTION_READ_ONLY: 'true' }), toOrders);
    expect(res.statusCode).toBe(403);
    expect(brokerWrites()).toHaveLength(0);
  });
});

describe('stream reader and tail preconditions', () => {
  const read = (server: FastifyInstance, queue: string) =>
    server.inject({
      method: 'POST',
      url: `${base}/stream`,
      payload: { vhost: 'v', queue, offset: { kind: 'first' }, count: 5 },
    });

  it('needs an AMQP URL on the connection', async () => {
    const res = await read(await start(), 'audit');
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/AMQP URL/);
  });

  it('reads only streams', async () => {
    const res = await read(await start({ RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:1' }), 'orders');
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toMatch(/not a stream/);
  });

  it('reads streams on read-only connections: reading changes nothing', async () => {
    const server = await start({
      RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:1',
      RABBIT_UI_CONNECTION_READ_ONLY: 'true',
    });
    // passes the guard and fails only at the (closed) AMQP port
    const res = await read(server, 'audit');
    expect(res.statusCode).toBe(502);
    expect(res.json().message).toMatch(/AMQP port is not reachable/);
  });

  it('refuses a tail on a read-only connection before opening the stream', async () => {
    const res = await (
      await start({
        RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:1',
        RABBIT_UI_CONNECTION_READ_ONLY: 'true',
      })
    ).inject({ method: 'GET', url: `${base}/tail?vhost=v&exchange=orders` });
    expect(res.statusCode).toBe(403);
  });

  it('refuses a tail started by another web site', async () => {
    const res = await (
      await start({ RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:1' })
    ).inject({
      method: 'GET',
      url: `${base}/tail?vhost=v&exchange=orders`,
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    expect(res.statusCode).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('bounds the read count and validates the offset', async () => {
    const server = await start({ RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:1' });
    const bad = [
      { offset: { kind: 'first' }, count: MAX_STREAM_READ_COUNT + 1 },
      { offset: { kind: 'offset', value: -1 }, count: 1 },
      { offset: { kind: 'timestamp', value: 'yesterday' }, count: 1 },
    ];
    for (const body of bad) {
      const res = await server.inject({
        method: 'POST',
        url: `${base}/stream`,
        payload: { vhost: 'v', queue: 'audit', ...body },
      });
      expect(res.statusCode).toBe(400);
    }
  });
});
