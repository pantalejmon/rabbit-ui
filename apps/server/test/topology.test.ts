import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract.dto';
import { queueId } from '@rabbit-ui/core/topology/model.logic';
import type { NodeStats } from '@rabbit-ui/core/topology/model.dto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MAX_PUBLISHER_CHANNELS } from '../src/modules/topology/client-layer.source.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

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
  ratesMode: 'basic' as 'basic' | 'detailed',
  tags: ['administrator'],
  /** Extra publishing channels beyond the two fixed ones, for the read cap. */
  extraPublishers: 0,
  requests: [] as string[],
  /** What the fake `rabbitmq_prometheus` endpoint answers; `undefined` → 404. */
  metrics: undefined as string | undefined,
};

let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  broker = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split('?')[0]!);
    state.requests.push(path);
    if (path === '/metrics/detailed' && state.metrics !== undefined) {
      res.setHeader('content-type', 'text/plain');
      return res.end(state.metrics);
    }
    res.setHeader('content-type', 'application/json');
    const routes: Record<string, unknown> = {
      '/api/exchanges/v': state.exchanges,
      '/api/queues/v': state.queues,
      '/api/bindings/v': state.bindings,
      '/api/policies/v': [],
      '/api/operator-policies/v': [],
      '/api/vhosts/v/connections': [
        {
          name: '10.0.0.7:5000 -> 10.0.0.1:5672',
          vhost: 'v',
          user: 'app',
          peer_host: '10.0.0.7',
          type: 'network',
          client_properties: { connection_name: 'billing' },
        },
      ],
      '/api/consumers/v': [
        {
          consumer_tag: 't1',
          queue: { name: 'q1', vhost: 'v' },
          channel_details: { name: 'ch', connection_name: '10.0.0.7:5000 -> 10.0.0.1:5672' },
          ack_required: true,
          exclusive: false,
          prefetch_count: 10,
        },
      ],
      '/api/vhosts/v/channels': [
        { name: 'quiet (1)', message_stats: { publish: 0 } },
        { name: 'busy (2)', message_stats: { publish: 9 } },
        ...Array.from({ length: state.extraPublishers }, (_, index) => ({
          name: `extra (${index})`,
          message_stats: { publish: 1 },
        })),
      ],
      '/api/channels/busy (2)': {
        name: 'busy (2)',
        vhost: 'v',
        user: 'app',
        number: 2,
        connection_details: { name: '10.0.0.7:5000 -> 10.0.0.1:5672', peer_host: '10.0.0.7' },
        publishes: [
          { exchange: { name: 'orders', vhost: 'v' }, stats: { publish_details: { rate: 4 } } },
        ],
      },
      '/api/overview': {
        rates_mode: state.ratesMode,
        rabbitmq_version: '4.1.0',
        management_version: '4.1.0',
        cluster_name: 'c',
        node: 'n',
      },
      '/api/whoami': { name: 'admin', tags: state.tags },
      '/api/nodes': [{ name: 'n', running: true, enabled_plugins: ['rabbitmq_management'] }],
    };
    if (!(path in routes)) {
      res.statusCode = 404;
      return res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
    }
    res.end(JSON.stringify(routes[path]));
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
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
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/none',
      ...env,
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
      let index;
      while ((index = buf.indexOf('\n\n')) >= 0) {
        const data = /^data: (.*)$/m.exec(buf.slice(0, index))?.[1];
        buf = buf.slice(index + 2);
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
    const server = await start();
    const res = await server.inject('/api/connections/default/topology?vhost=v');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      vhost: 'v',
      nodes: expect.any(Array),
      edges: [expect.objectContaining({ kind: 'binding' })],
    });
  });

  describe('clients layer', () => {
    afterEach(() => {
      state.ratesMode = 'basic';
      state.tags = ['administrator'];
      state.extraPublishers = 0;
    });

    it('lists clients with what they consume, and says why publishers are unknown', async () => {
      const server = await start();
      const res = await server.inject('/api/connections/default/topology/clients?vhost=v');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        clients: [{ vhost: 'v', name: 'billing', named: true, connections: 1 }],
        consumes: [{ client: 'billing', queue: 'q1', consumers: 1, prefetch: 10 }],
        publishes: [],
        publishers: 'detailed-rates-off',
        ownConnectionsOnly: false,
      });
      expect(state.requests.some((request) => request.startsWith('/api/channels/'))).toBe(false);
    });

    it('reads only the publishing channels with detailed rates', async () => {
      state.ratesMode = 'detailed';
      state.requests.length = 0;
      const server = await start();
      const res = await server.inject('/api/connections/default/topology/clients?vhost=v');
      expect(res.json()).toMatchObject({
        publishes: [{ client: 'billing', exchange: 'orders', rate: 4 }],
        publishers: 'shown',
        skippedChannels: 0,
      });
      expect(state.requests.filter((request) => request.startsWith('/api/channels/'))).toEqual([
        '/api/channels/busy (2)',
      ]);
    });

    it('reads at most MAX_PUBLISHER_CHANNELS channels, busiest first, and counts the rest', async () => {
      state.ratesMode = 'detailed';
      state.extraPublishers = MAX_PUBLISHER_CHANNELS;
      state.requests.length = 0;
      const server = await start();
      const res = await server.inject('/api/connections/default/topology/clients?vhost=v');
      const read = state.requests.filter((request) => request.startsWith('/api/channels/'));
      expect(read).toHaveLength(MAX_PUBLISHER_CHANNELS);
      expect(read[0]).toBe('/api/channels/busy (2)');
      expect(res.json()).toMatchObject({ skippedChannels: 1 });
    });

    it('says when the user sees only its own connections', async () => {
      state.tags = ['management'];
      const server = await start();
      const res = await server.inject('/api/connections/default/topology/clients?vhost=v');
      expect(res.json()).toMatchObject({ ownConnectionsOnly: true });
    });
  });

  it('requires a vhost', async () => {
    const server = await start();
    expect((await server.inject('/api/connections/default/topology')).statusCode).toBe(400);
  });

  it('streams source, topology and then stats-only updates', async () => {
    const server = await start();
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    const events = await readEvents(
      `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
      (ev) => ev.some((event) => event.type === 'stats'),
    );
    const types = events.map((event) => event.type);
    expect(types[0]).toBe('source');
    expect(types).toContain('topology');
    const source = events.find((event) => event.type === 'source');
    // No AMQP URL configured → polling, with an explanation.
    expect(source).toMatchObject({
      source: { mode: 'polling', note: expect.stringContaining('AMQP URL') },
    });
  });

  it('pushes a new topology when the structure changes', async () => {
    const server = await start();
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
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
        ev.some(
          (event) =>
            event.type === 'topology' && event.topology.nodes.some((node) => node.name === 'q2'),
        ),
    );
    expect(events.filter((event) => event.type === 'topology').length).toBeGreaterThanOrEqual(2);
    state.queues.pop();
  });

  it('shares one poller between subscribers and stops when they leave', async () => {
    const server = await start();
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    state.requests.length = 0;
    const url = `${address}/api/connections/default/topology/stream?vhost=v&interval=20`;
    await Promise.all([
      readEvents(url, (ev) => ev.filter((event) => event.type === 'stats').length >= 3),
      readEvents(url, (ev) => ev.filter((event) => event.type === 'stats').length >= 3),
    ]);
    const queueCalls = state.requests.filter((request) => request === '/api/queues/v').length;
    // Two independent pollers would need ≥ 8 calls for 3 stats ticks each.
    expect(queueCalls).toBeLessThan(8);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const after = state.requests.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(state.requests.length).toBe(after); // nobody subscribed → no polling
  });
  it('ends open streams when the server closes, instead of waiting for the clients', async () => {
    const server = await start();
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    const res = await fetch(`${address}/api/connections/default/topology/stream?vhost=v`);
    const reader = res.body!.getReader();
    await reader.read(); // the stream is open
    const closed = server.close().then(() => 'closed');
    const deadline = new Promise((resolve) => setTimeout(() => resolve('still open'), 2000));
    expect(await Promise.race([closed, deadline])).toBe('closed');
    // the client sees the stream end rather than a dropped connection
    let done = false;
    while (!done) {
      done = (await reader.read()).done;
    }
  });

  describe('with Prometheus as the stats source', () => {
    afterEach(() => {
      state.metrics = undefined;
    });

    /** q1's stats after each stats event, as the browser holds them: ticks carry only changes. */
    function q1Stats(events: TopologyStreamEvent[]) {
      const id = queueId('v', 'q1');
      let current: NodeStats | undefined;
      const seen: Array<NodeStats | undefined> = [];
      for (const event of events) {
        if (event.type === 'topology') {
          current = event.topology.nodes.find((node) => node.id === id)?.stats;
        } else if (event.type === 'stats') {
          current = event.stats[id] ?? current;
          seen.push(current);
        }
      }
      return seen;
    }

    it('takes counts and rates from the metrics endpoint and says so', async () => {
      let published = 0;
      state.metrics = '';
      const grow = setInterval(() => {
        published += 10;
        state.metrics = `rabbitmq_build_info{rabbitmq_version="4.1.0"} 1
rabbitmq_detailed_queue_messages{vhost="v",queue="q1"} 42
rabbitmq_detailed_queue_exchange_messages_published_total{vhost="v",exchange="orders",queue="q1"} ${published}
`;
      }, 10);
      try {
        const server = await start({ RABBIT_UI_PROMETHEUS_URLS: brokerUrl });
        const address = await server.listen({ port: 0, host: '127.0.0.1' });
        const events = await readEvents(
          `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
          (ev) => q1Stats(ev).some((nodeStats) => (nodeStats?.publishIn ?? 0) > 0),
        );
        expect(events.findLast((event) => event.type === 'source')).toMatchObject({
          source: { stats: 'prometheus', rates: 'prometheus' },
        });
        // the management API says 1 message; Prometheus wins
        expect(q1Stats(events).at(-1)).toMatchObject({ messages: 42 });
      } finally {
        clearInterval(grow);
      }
    });

    it('takes only counts from RabbitMQ before 4.0, which has no traffic counters there', async () => {
      state.metrics = `rabbitmq_build_info{rabbitmq_version="3.13.7"} 1
rabbitmq_detailed_queue_messages{vhost="v",queue="q1"} 42
`;
      const server = await start({ RABBIT_UI_PROMETHEUS_URLS: brokerUrl });
      const address = await server.listen({ port: 0, host: '127.0.0.1' });
      const events = await readEvents(
        `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
        (ev) => q1Stats(ev).length >= 3,
      );
      expect(events.findLast((event) => event.type === 'source')).toMatchObject({
        source: { stats: 'prometheus', rates: 'management' },
      });
      const last = q1Stats(events).at(-1);
      expect(last).toMatchObject({ messages: 42 });
      expect(last?.publishIn).toBeUndefined();
      // 42 stands still: once sent, later ticks leave q1 out
      const ticks = events.filter((event) => event.type === 'stats');
      expect(ticks.at(-1)?.type === 'stats' && ticks.at(-1)?.stats).not.toHaveProperty(
        queueId('v', 'q1'),
      );
    });

    it('falls back to the management counts and reports why while the endpoint fails', async () => {
      const server = await start({ RABBIT_UI_PROMETHEUS_URLS: brokerUrl });
      const address = await server.listen({ port: 0, host: '127.0.0.1' });
      const events = await readEvents(
        `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
        (ev) =>
          ev.some((event) => event.type === 'source' && event.source.statsProblem !== undefined),
      );
      const failing = events.findLast((event) => event.type === 'source');
      expect(failing).toMatchObject({
        source: { stats: 'prometheus', statsProblem: expect.stringContaining('/metrics/detailed') },
      });
      const topology = events.find((event) => event.type === 'topology');
      expect(
        topology?.type === 'topology' && topology.topology.nodes.find((node) => node.name === 'q1'),
      ).toMatchObject({ stats: { messages: 1 } });
    });

    it('reports the management API as the source without Prometheus URLs', async () => {
      const server = await start();
      const address = await server.listen({ port: 0, host: '127.0.0.1' });
      const events = await readEvents(
        `${address}/api/connections/default/topology/stream?vhost=v&interval=20`,
        (ev) => ev.some((event) => event.type === 'source'),
      );
      expect(events[0]).toMatchObject({ source: { stats: 'management', rates: 'management' } });
      expect(events[0]?.type === 'source' && events[0].source.statsProblem).toBeFalsy();
    });
  });
});
