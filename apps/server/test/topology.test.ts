import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';

/** Fake broker with a mutable topology for vhost "v". */
const state = {
  exchanges: [
    {
      name: 'orders',
      vhost: 'v',
      type: 'topic',
      durable: true,
      auto_delete: false,
      internal: false,
      arguments: {},
    },
  ],
  queues: [
    {
      name: 'q1',
      vhost: 'v',
      type: 'classic',
      durable: true,
      auto_delete: false,
      arguments: {},
      messages: 1,
    },
  ],
  bindings: [
    {
      source: 'orders',
      vhost: 'v',
      destination: 'q1',
      destination_type: 'queue',
      routing_key: 'a.#',
      arguments: {},
      properties_key: 'a.%23',
    },
  ],
  requests: [] as string[],
};

let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  broker = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    state.requests.push(path);
    res.setHeader('content-type', 'application/json');
    const routes: Record<string, unknown> = {
      '/api/exchanges/v': state.exchanges,
      '/api/queues/v': state.queues,
      '/api/bindings/v': state.bindings,
      '/api/policies/v': [],
      '/api/operator-policies/v': [],
      '/api/overview': {
        rabbitmq_version: '4.1.0',
        management_version: '4.1.0',
        cluster_name: 'c',
        node: 'n',
      },
      '/api/whoami': { name: 'admin', tags: ['administrator'] },
      '/api/nodes': [{ name: 'n', running: true, enabled_plugins: ['rabbitmq_management'] }],
    };
    if (!(path in routes)) {
      res.statusCode = 404;
      return res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
    }
    res.end(JSON.stringify(routes[path]));
  });
  await new Promise<void>((r) => broker.listen(0, '127.0.0.1', r));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});
afterAll(() => new Promise<void>((r) => broker.close(() => r())));

async function start() {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: brokerUrl,
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/none',
    },
  });
  app = await buildApp({ config, logger: false, hub: { minIntervalMs: 20, eventDebounceMs: 5 } });
  return app;
}

/** Reads server-sent events until `until` returns true. */
async function readEvents(
  url: string,
  until: (events: TopologyStreamEvent[]) => boolean,
  timeoutMs = 3000,
) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const events: TopologyStreamEvent[] = [];
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (!until(events)) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buf += dec.decode(value);
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const data = /^data: (.*)$/m.exec(buf.slice(0, i))?.[1];
        buf = buf.slice(i + 2);
        if (data) {
          events.push(JSON.parse(data));
        }
      }
    }
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
  return events;
}

describe('topology endpoints', () => {
  it('returns a one-shot topology', async () => {
    const a = await start();
    const res = await a.inject('/api/connections/default/topology?vhost=v');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      vhost: 'v',
      nodes: expect.any(Array),
      edges: [expect.objectContaining({ kind: 'binding' })],
    });
  });

  it('requires a vhost', async () => {
    const a = await start();
    expect((await a.inject('/api/connections/default/topology')).statusCode).toBe(400);
  });

  it('streams source, topology and then stats-only updates', async () => {
    const a = await start();
    const address = await a.listen({ port: 0, host: '127.0.0.1' });
    const events = await readEvents(
      `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
      (ev) => ev.some((e) => e.type === 'stats'),
    );
    const types = events.map((e) => e.type);
    expect(types[0]).toBe('source');
    expect(types).toContain('topology');
    const source = events.find((e) => e.type === 'source');
    // No AMQP URL configured → polling, with an explanation.
    expect(source).toMatchObject({
      source: { mode: 'polling', note: expect.stringContaining('AMQP URL') },
    });
  });

  it('pushes a new topology when the structure changes', async () => {
    const a = await start();
    const address = await a.listen({ port: 0, host: '127.0.0.1' });
    setTimeout(() => {
      state.queues.push({
        name: 'q2',
        vhost: 'v',
        type: 'classic',
        durable: true,
        auto_delete: false,
        arguments: {},
        messages: 0,
      });
    }, 150);
    const events = await readEvents(
      `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
      (ev) =>
        ev.some((e) => e.type === 'topology' && e.topology.nodes.some((n) => n.name === 'q2')),
    );
    expect(events.filter((e) => e.type === 'topology').length).toBeGreaterThanOrEqual(2);
    state.queues.pop();
  });

  it('shares one poller between subscribers and stops when they leave', async () => {
    const a = await start();
    const address = await a.listen({ port: 0, host: '127.0.0.1' });
    state.requests.length = 0;
    const url = `${address}/api/connections/default/topology/stream?vhost=v&interval=20`;
    await Promise.all([
      readEvents(url, (ev) => ev.filter((e) => e.type === 'stats').length >= 3),
      readEvents(url, (ev) => ev.filter((e) => e.type === 'stats').length >= 3),
    ]);
    const queueCalls = state.requests.filter((p) => p === '/api/queues/v').length;
    // Two independent pollers would need ≥ 8 calls for 3 stats ticks each.
    expect(queueCalls).toBeLessThan(8);
    await new Promise((r) => setTimeout(r, 120));
    const after = state.requests.length;
    await new Promise((r) => setTimeout(r, 120));
    expect(state.requests.length).toBe(after); // nobody subscribed → no polling
  });
  it('ends open streams when the server closes, instead of waiting for the clients', async () => {
    const a = await start();
    const address = await a.listen({ port: 0, host: '127.0.0.1' });
    const res = await fetch(`${address}/api/connections/default/topology/stream?vhost=v`);
    const reader = res.body!.getReader();
    await reader.read(); // the stream is open
    const closed = a.close().then(() => 'closed');
    const deadline = new Promise((r) => setTimeout(() => r('still open'), 2000));
    expect(await Promise.race([closed, deadline])).toBe('closed');
    // the client sees the stream end rather than a dropped connection
    let done = false;
    while (!done) {
      done = (await reader.read()).done;
    }
  });
});
