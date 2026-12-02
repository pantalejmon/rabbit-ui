/**
 * Integration tests against the fixture brokers from dev/docker-compose.yml
 * (`pnpm broker:up`). Override with RABBIT_UI_IT_URL.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { detectCapabilities } from '../src/capabilities/capabilities.js';
import { ManagementClient } from '../src/management/client.js';
import { versionAtLeast } from '../src/management/version.js';
import { buildTopology } from '../src/topology/build.js';
import { exchangeId, queueId } from '../src/topology/model.js';
import { simulateRoute } from '../src/topology/routing.js';
import { emptyShovelForm, shovelValueFromForm } from '../src/shovels/form.js';

const url = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const as = (user: string) =>
  new ManagementClient({ url, auth: { type: 'basic', username: user, password: user } });

const admin = as('admin');

beforeAll(async () => {
  await admin.overview(); // fail fast with a clear error when the broker is down
});

describe('topology reads', () => {
  it('reads overview', async () => {
    const o = await admin.overview();
    expect(versionAtLeast(o.rabbitmq_version, '3.12.0')).toBe(true);
  });

  it('lists fixture objects in the shop vhost', async () => {
    const [exchanges, queues, bindings] = await Promise.all([
      admin.exchanges('shop', { disableStats: true }),
      admin.queues('shop', { columns: ['name', 'type', 'arguments'] }),
      admin.bindings('shop'),
    ]);
    expect(exchanges.map((e) => e.name)).toContain('orders');
    const created = queues.find((q) => q.name === 'orders.created');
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

  it('reads shovel definitions and status', async () => {
    const params = await admin.parameters('shovel', 'shop');
    expect(params.map((p) => p.name).sort()).toEqual(['broken-shovel', 'outbox-to-archive']);
    // A shovel that is still connecting may be missing from the status list for a
    // few seconds (observed on 3.13), so wait for both to show up.
    await expect
      .poll(async () => (await admin.shovels('shop')).map((s) => s.name).sort(), {
        timeout: 15_000,
        interval: 500,
      })
      .toEqual(['broken-shovel', 'outbox-to-archive']);
  });
});

describe('errors', () => {
  it('bad password → unauthorized', async () => {
    const c = new ManagementClient({
      url,
      auth: { type: 'basic', username: 'admin', password: 'wrong' },
    });
    await expect(c.overview()).rejects.toMatchObject({ kind: 'unauthorized' });
  });

  it('missing tag → forbidden', async () => {
    await expect(as('dev').nodes()).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('unreachable broker → network', async () => {
    const c = new ManagementClient({
      url: 'http://127.0.0.1:1',
      auth: { type: 'none' },
      retries: 0,
    });
    await expect(c.overview()).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('detectCapabilities', () => {
  it('admin sees all fixture plugins', async () => {
    const c = await detectCapabilities(admin);
    expect(c.plugins).toContain('rabbitmq_shovel_management');
    expect(c.features['shovels.manage'].status).toBe('available');
    expect(c.features.events.status).toBe('available');
  });

  it('monitoring user cannot manage shovels', async () => {
    const c = await detectCapabilities(as('viewer'));
    expect(c.features['shovels.status'].status).toBe('available');
    expect(c.features['shovels.manage'].status).toBe('unavailable');
  });

  it('management user degrades to unknown plugins', async () => {
    const c = await detectCapabilities(as('dev'));
    expect(c.plugins).toBeNull();
    expect(c.features.nodes.status).toBe('unavailable');
    expect(c.features['definitions.export'].status).toBe('unavailable');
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
    const t = buildTopology({ vhost: 'shop', exchanges, queues, bindings, policies });
    const has = (kind: string, source: string, target: string) =>
      t.edges.some((e) => e.kind === kind && e.source === source && e.target === target);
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

    const r = simulateRoute(t, {
      exchangeId: exchangeId('shop', 'events.headers'),
      routingKey: '',
      headers: { region: 'eu' },
    });
    expect(r.queues).toEqual([queueId('shop', 'events.eu')]);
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
      await expect
        .poll(async () => (await admin.shovels('shop')).find((s) => s.name === 'it-temp')?.state, {
          timeout: 15_000,
          interval: 500,
        })
        .toBe('running');
      await admin.restartShovel('shop', 'it-temp');
    } finally {
      await admin.deleteParameter('shovel', 'shop', 'it-temp');
      await admin.request('DELETE', '/queues/shop/it-temp.target').catch(() => undefined);
    }
  });
});

describe('topology editing against a real broker', () => {
  it('creates and removes an exchange, queue and binding', async () => {
    const v = 'shop';
    await admin.createExchange(v, 'it.edit.x', { type: 'topic', durable: true });
    await admin.createQueue(v, 'it.edit.q', {
      durable: true,
      arguments: { 'x-queue-type': 'classic' },
    });
    try {
      await admin.createBinding(v, 'it.edit.x', 'queue', 'it.edit.q', { routing_key: 'a.#' });
      const b = (await admin.bindings(v)).find(
        (x) => x.source === 'it.edit.x' && x.destination === 'it.edit.q',
      )!;
      expect(b.properties_key).toBe('a.%23');
      await admin.deleteBinding(v, 'it.edit.x', 'queue', 'it.edit.q', b.properties_key);
      expect((await admin.bindings(v)).some((x) => x.source === 'it.edit.x')).toBe(false);
      await admin.purgeQueue(v, 'it.edit.q');
    } finally {
      await admin.deleteQueue(v, 'it.edit.q', { ifEmpty: true });
      await admin.deleteExchange(v, 'it.edit.x', { ifUnused: true });
    }
    await expect(admin.queue(v, 'it.edit.q')).rejects.toMatchObject({ kind: 'not_found' });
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
