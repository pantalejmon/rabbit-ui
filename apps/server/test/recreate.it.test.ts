/**
 * Editing queues and exchanges against the fixture broker (`pnpm broker:up`), in a vhost of its
 * own: a queue keeps its messages and bindings through a change of type, an exchange its
 * bindings through a rename. Override with RABBIT_UI_IT_URL and RABBIT_UI_IT_AMQP_URL.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import type { RecreateJob } from '@rabbit-ui/core/topology/recreate.dto';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const amqpUrl = process.env.RABBIT_UI_IT_AMQP_URL ?? 'amqp://localhost:5672';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
const VHOST = 'it-edit';
const MESSAGES = 50;
const WAIT_MS = 30_000;
const base = `/api/connections/default`;
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({
    config: loadConfig({
      env: {
        RABBIT_UI_MANAGEMENT_URL: managementUrl,
        RABBIT_UI_AMQP_URL: amqpUrl,
        RABBIT_UI_USERNAME: 'admin',
        RABBIT_UI_PASSWORD: 'admin',
        RABBIT_UI_STATIC_DIR: '/none',
      },
    }),
    logger: false,
  });
  await admin.request('PUT', `/vhosts/${VHOST}`, { body: {} });
  await admin.request('PUT', `/permissions/${VHOST}/admin`, {
    body: { configure: '.*', write: '.*', read: '.*' },
  });
  await admin.createExchange(VHOST, 'it.orders', { type: 'topic', durable: true });
  await admin.createQueue(VHOST, 'it.billing', { durable: true, arguments: {} });
  await admin.createBinding(VHOST, 'it.orders', 'queue', 'it.billing', { routing_key: 'order.*' });
  for (let index = 0; index < MESSAGES; index++) {
    await admin.request('POST', `/exchanges/${VHOST}/it.orders/publish`, {
      body: {
        properties: { message_id: `m${index}` },
        routing_key: 'order.created',
        payload: `message ${index}`,
        payload_encoding: 'string',
      },
    });
  }
});
afterAll(async () => {
  await admin.request('DELETE', `/vhosts/${VHOST}`).catch(() => undefined);
  await app.close();
});

async function edit(path: string, payload: object): Promise<RecreateJob> {
  const res = await app.inject({ method: 'POST', url: `${base}/${path}/edit`, payload });
  expect(res.statusCode, res.body).toBe(202);
  const { id } = res.json<RecreateJob>();
  let job = res.json<RecreateJob>();
  await expect
    .poll(
      async () => {
        job = (await app.inject(`${base}/edits/${id}`)).json<RecreateJob>();
        return job.status;
      },
      { timeout: WAIT_MS, interval: 250 },
    )
    .not.toBe('running');
  return job;
}

describe('editing', () => {
  it('turns a classic queue into a quorum queue with its messages and bindings', async () => {
    const job = await edit(`queues/${VHOST}/it.billing`, {
      name: 'it.billing',
      draft: { type: 'quorum', durable: true, autoDelete: false, arguments: {} },
    });
    expect(job.error).toBeUndefined();
    expect(job.moved).toBe(MESSAGES * 2); // into the temporary queue and back
    const queue = await admin.queue(VHOST, 'it.billing');
    expect(queue.type).toBe('quorum');
    const got = await admin.request<{ payload: string }[]>(
      'POST',
      `/queues/${VHOST}/it.billing/get`,
      { body: { count: MESSAGES + 1, ackmode: 'ack_requeue_true', encoding: 'auto' } },
    );
    expect(got.map((message) => message.payload)).toEqual(
      Array.from({ length: MESSAGES }, (_, index) => `message ${index}`),
    );
    const bindings = await admin.queueBindings(VHOST, 'it.billing');
    expect(
      bindings.filter((binding) => binding.source !== '').map((binding) => binding.routing_key),
    ).toEqual(['order.*']);
    const queues = await admin.request<{ name: string }[]>('GET', `/queues/${VHOST}`);
    expect(queues.map((queue) => queue.name)).toEqual(['it.billing']);
  });

  it('renames an exchange with its bindings', async () => {
    const job = await edit(`exchanges/${VHOST}/it.orders`, {
      name: 'it.sales',
      draft: { type: 'topic', durable: true, autoDelete: false, internal: false, arguments: {} },
    });
    expect(job.error).toBeUndefined();
    const bindings = await admin.exchangeBindings(VHOST, 'it.sales', 'source');
    expect(bindings.map((binding) => [binding.destination, binding.routing_key])).toEqual([
      ['it.billing', 'order.*'],
    ]);
    await expect(admin.exchange(VHOST, 'it.orders')).rejects.toMatchObject({ kind: 'not_found' });
  });
});
