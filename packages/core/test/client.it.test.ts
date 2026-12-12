/**
 * Integration tests against the fixture brokers from dev/docker-compose.yml
 * (`pnpm broker:up`). Override with RABBIT_UI_IT_URL.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { detectCapabilities } from '../src/capabilities/capabilities.logic.js';
import { ManagementClient } from '../src/management/management.client.js';
import { versionAtLeast } from '../src/management/version.util.js';
import { buildTopology } from '../src/topology/build.logic.js';
import { exchangeId, queueId } from '../src/topology/model.logic.js';
import { simulateRoute } from '../src/topology/routing.logic.js';
import { emptyShovelForm, shovelValueFromForm } from '../src/shovels/form.logic.js';

const url = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
/** Covers a retrying shovel's longest absence from the status list, and one try after it. */
const SHOVEL_STATUS_WAIT_MS = 45_000;
const as = (user: string) =>
  new ManagementClient({ url, auth: { type: 'basic', username: user, password: user } });

const admin = as('admin');

beforeAll(async () => {
  await admin.overview(); // fail fast with a clear error when the broker is down
});

describe('topology reads', () => {
  it('reads overview', async () => {
    const overview = await admin.overview();
    expect(versionAtLeast(overview.rabbitmq_version, '3.12.0')).toBe(true);
  });

  it('lists fixture objects in the shop vhost', async () => {
    const [exchanges, queues, bindings] = await Promise.all([
      admin.exchanges('shop', { disableStats: true }),
      admin.queues('shop', { columns: ['name', 'type', 'arguments'] }),
      admin.bindings('shop'),
    ]);
    expect(exchanges.map((exchange) => exchange.name)).toContain('orders');
    const created = queues.find((queue) => queue.name === 'orders.created');
    expect(created?.arguments['x-queue-type']).toBe('quorum');
    expect(bindings).toContainEqual(
      expect.objectContaining({
        source: 'orders',
        destination: 'audit',
        destination_type: 'exchange',
      }),
    );
  });

  it('pages through queues', async () => {
    const all = await admin.collectPages((page) =>
      admin.queuesPage(undefined, { page, pageSize: 3 }),
    );
    const unpaged = await admin.queues(undefined, { columns: ['name'] });
    expect(all.length).toBe(unpaged.length);
  });

  it('handles the default vhost and missing objects', async () => {
    await expect(admin.queue('/', 'hello')).resolves.toMatchObject({ name: 'hello', vhost: '/' });
    await expect(admin.queue('/', 'nope')).rejects.toMatchObject({ kind: 'not_found' });
  });

  it(
    'reads shovel definitions and status',
    async () => {
      const params = await admin.parameters('shovel', 'shop');
      expect(params.map((param) => param.name).sort()).toEqual([
        'broken-shovel',
        'outbox-to-archive',
      ]);
      // A shovel that cannot connect is listed only while it tries ('starting', ~5 s) and is
      // missing between tries; right after the seed, for up to ~15 s (4.0, docs/compatibility.md).
      // Wait long enough to see a try after that.
      await expect
        .poll(async () => (await admin.shovels('shop')).map((status) => status.name).sort(), {
          timeout: SHOVEL_STATUS_WAIT_MS,
          interval: 500,
        })
        .toEqual(['broken-shovel', 'outbox-to-archive']);
    },
    SHOVEL_STATUS_WAIT_MS + 5_000,
  );
});

describe('errors', () => {
  it('bad password → unauthorized', async () => {
    const managementClient = new ManagementClient({
      url,
      auth: { type: 'basic', username: 'admin', password: 'wrong' },
    });
    await expect(managementClient.overview()).rejects.toMatchObject({ kind: 'unauthorized' });
  });

  it('missing tag → forbidden', async () => {
    await expect(as('dev').nodes()).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('unreachable broker → network', async () => {
    const managementClient = new ManagementClient({
      url: 'http://127.0.0.1:1',
      auth: { type: 'none' },
      retries: 0,
    });
    await expect(managementClient.overview()).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('detectCapabilities', () => {
  it('admin sees all fixture plugins', async () => {
    const capabilities = await detectCapabilities(admin);
    expect(capabilities.plugins).toContain('rabbitmq_shovel_management');
    expect(capabilities.features['shovels.manage'].status).toBe('available');
    expect(capabilities.features.events.status).toBe('available');
  });

  it('monitoring user cannot manage shovels', async () => {
    const capabilities = await detectCapabilities(as('viewer'));
    expect(capabilities.features['shovels.status'].status).toBe('available');
    expect(capabilities.features['shovels.manage'].status).toBe('unavailable');
  });

  it('management user degrades to unknown plugins', async () => {
    const capabilities = await detectCapabilities(as('dev'));
    expect(capabilities.plugins).toBeNull();
    expect(capabilities.features.nodes.status).toBe('unavailable');
    expect(capabilities.features['definitions.export'].status).toBe('unavailable');
  });
});

describe('topology against a real broker', () => {
  it('builds the fixture graph including policy-based edges', async () => {
    const [exchanges, queues, bindings, policies] = await Promise.all([
      admin.exchanges('shop'),
      admin.queues('shop'),
      admin.bindings('shop'),
      admin.policies('shop'),
    ]);
    const topology = buildTopology({ vhost: 'shop', exchanges, queues, bindings, policies });
    const has = (kind: string, source: string, target: string) =>
      topology.edges.some(
        (edge) => edge.kind === kind && edge.source === source && edge.target === target,
      );
    expect(
      has('dead-letter', queueId('shop', 'orders.created'), exchangeId('shop', 'orders.dlx')),
    ).toBe(true);
    expect(
      has('dead-letter', queueId('shop', 'payments.refunds'), exchangeId('shop', 'orders.dlx')),
    ).toBe(true);
    expect(
      has('alternate', exchangeId('shop', 'payments'), exchangeId('shop', 'orders.unrouted')),
    ).toBe(true);
    expect(has('binding', exchangeId('shop', 'orders'), exchangeId('shop', 'audit'))).toBe(true);

    const routeResult = simulateRoute(topology, {
      exchangeId: exchangeId('shop', 'events.headers'),
      routingKey: '',
      headers: { region: 'eu' },
    });
    expect(routeResult.queues).toEqual([queueId('shop', 'events.eu')]);
  });
});

describe('shovel parameters against a real broker', () => {
  it('creates, reads, restarts and deletes a dynamic shovel', async () => {
    const value = shovelValueFromForm({
      ...emptyShovelForm('shop'),
      name: 'it-temp',
      src: { ...emptyShovelForm('shop').src, uris: ['amqp:///shop'], name: 'orders.dlq' },
      dest: { ...emptyShovelForm('shop').dest, uris: ['amqp:///shop'], name: 'it-temp.target' },
    });
    await admin.setParameter('shovel', 'shop', 'it-temp', value);
    try {
      const back = await admin.parameter<Record<string, unknown>>('shovel', 'shop', 'it-temp');
      expect(back.value).toMatchObject({
        'src-queue': 'orders.dlq',
        'dest-queue': 'it-temp.target',
      });
      const settled = () =>
        expect
          .poll(
            async () =>
              (await admin.shovels('shop')).find((status) => status.name === 'it-temp')?.state,
            { timeout: 15_000, interval: 500 },
          )
          .toBe('running');
      await settled();
      await admin.restartShovel('shop', 'it-temp');
      // Deleting a shovel while its restart still connects leaves a status entry stuck in
      // "starting" on 3.13 (docs/compatibility.md#shovels) – and breaks the next run's list.
      await settled();
    } finally {
      await admin.deleteParameter('shovel', 'shop', 'it-temp');
      await admin.request('DELETE', '/queues/shop/it-temp.target').catch(() => undefined);
    }
  });
});

describe('topology editing against a real broker', () => {
  it('creates and removes an exchange, queue and binding', async () => {
    const vhost = 'shop';
    await admin.createExchange(vhost, 'it.edit.x', { type: 'topic', durable: true });
    await admin.createQueue(vhost, 'it.edit.q', {
      durable: true,
      arguments: { 'x-queue-type': 'classic' },
    });
    try {
      await admin.createBinding(vhost, 'it.edit.x', 'queue', 'it.edit.q', { routing_key: 'a.#' });
      const binding = (await admin.bindings(vhost)).find(
        (binding) => binding.source === 'it.edit.x' && binding.destination === 'it.edit.q',
      )!;
      expect(binding.properties_key).toBe('a.%23');
      await admin.deleteBinding(vhost, 'it.edit.x', 'queue', 'it.edit.q', binding.properties_key);
      expect((await admin.bindings(vhost)).some((binding) => binding.source === 'it.edit.x')).toBe(
        false,
      );
      await admin.purgeQueue(vhost, 'it.edit.q');
    } finally {
      await admin.deleteQueue(vhost, 'it.edit.q', { ifEmpty: true });
      await admin.deleteExchange(vhost, 'it.edit.x', { ifUnused: true });
    }
    await expect(admin.queue(vhost, 'it.edit.q')).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('rejects conditional delete of quorum queues', async () => {
    await admin.createQueue('shop', 'it.edit.qq', {
      durable: true,
      arguments: { 'x-queue-type': 'quorum' },
    });
    try {
      await expect(
        admin.deleteQueue('shop', 'it.edit.qq', { ifEmpty: true }),
      ).rejects.toMatchObject({ kind: 'bad_request' });
    } finally {
      await admin.deleteQueue('shop', 'it.edit.qq');
    }
  });
});

describe('messages against a real broker', () => {
  const vhost = 'shop';
  const publishTo = (queue: string, payload: string) =>
    admin.publish(vhost, '', {
      properties: { headers: { n: 1, b: true } },
      routing_key: queue,
      payload,
      payload_encoding: 'string',
    });
  const peek = (
    queue: string,
    ackmode: 'ack_requeue_true' | 'ack_requeue_false' = 'ack_requeue_true',
  ) => admin.getMessages(vhost, queue, { count: 1, ackmode, encoding: 'auto' });

  it('publishes to the default exchange and reads the message back with typed headers', async () => {
    await admin.createQueue(vhost, 'it.msg.q', {
      durable: true,
      arguments: { 'x-queue-type': 'classic' },
    });
    try {
      expect(await publishTo('it.msg.q', '{"a":1}')).toEqual({ routed: true });
      const [first] = await peek('it.msg.q');
      expect(first).toMatchObject({
        payload: '{"a":1}',
        payload_encoding: 'string',
        redelivered: false,
        routing_key: 'it.msg.q',
        properties: { headers: { n: 1, b: true } },
      });
      expect((await peek('it.msg.q', 'ack_requeue_false'))[0]?.redelivered).toBe(true);
      expect(await peek('it.msg.q')).toEqual([]);
    } finally {
      await admin.deleteQueue(vhost, 'it.msg.q');
    }
  });

  it('reports unroutable messages as routed: false', async () => {
    await admin.createExchange(vhost, 'it.msg.x', {
      type: 'direct',
      durable: false,
      auto_delete: false,
    });
    try {
      expect(
        await admin.publish(vhost, 'it.msg.x', {
          properties: {},
          routing_key: 'nowhere',
          payload: 'x',
          payload_encoding: 'string',
        }),
      ).toEqual({ routed: false });
    } finally {
      await admin.deleteExchange(vhost, 'it.msg.x');
    }
  });

  it('refuses basic.get on streams with a bad request', async () => {
    await expect(peek('audit.log')).rejects.toMatchObject({ kind: 'bad_request' });
  });

  // docs/messages.md: whether a peek counts towards a quorum queue's delivery-limit depends on the version
  it('counts quorum requeues towards delivery-limit only before 4.3', async () => {
    const { rabbitmq_version } = await admin.overview();
    await admin.createQueue(vhost, 'it.msg.qq', {
      durable: true,
      arguments: { 'x-queue-type': 'quorum', 'x-delivery-limit': 1 },
    });
    try {
      await publishTo('it.msg.qq', 'x');
      for (let index = 0; index < 3; index++) {
        await peek('it.msg.qq');
      }
      const left = await peek('it.msg.qq');
      if (versionAtLeast(rabbitmq_version, '4.3.0')) {
        expect(left).toHaveLength(1);
        expect(left[0]?.properties).toMatchObject({ headers: { 'x-acquired-count': 3 } });
      } else {
        expect(left).toEqual([]);
      }
    } finally {
      await admin.deleteQueue(vhost, 'it.msg.qq');
    }
  });
});
