import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { RecreateJobs } from '../src/modules/topology/recreate.jobs.js';

/** Broker state the mock answers from, by Management API path. */
const objects = new Map<string, unknown>();
const writes: string[] = [];
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  broker = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    const path = req.url!.split('?')[0]!;
    if (req.method !== 'GET') {
      writes.push(`${req.method} ${path}`);
      // the next read sees the write, as on a broker
      if (req.method === 'DELETE') {
        objects.delete(path);
      } else {
        objects.set(path, {});
      }
      res.statusCode = 204;
      return res.end();
    }
    if (objects.has(path)) {
      return res.end(JSON.stringify(objects.get(path)));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});
beforeEach(() => {
  objects.clear();
  writes.length = 0;
  objects.set('/api/queues/v/q', { name: 'q', type: 'classic', consumers: 0, messages: 0 });
  objects.set('/api/exchanges/v/x', { name: 'x', type: 'topic' });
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
      // the edits below are refused before anything would connect to it
      RABBIT_UI_AMQP_URL: 'amqp://127.0.0.1:9',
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
const queueDraft = { type: 'quorum', durable: true, autoDelete: false, arguments: {} };
const exchangeDraft = {
  type: 'direct',
  durable: true,
  autoDelete: false,
  internal: false,
  arguments: {},
};

async function editQueue(body: Record<string, unknown>, env?: Record<string, string>) {
  const server = await start(env);
  return server.inject({ method: 'POST', url: `${base}/queues/v/q/edit`, payload: body });
}

describe('editing a queue is refused before any write', () => {
  it('while it has consumers – they hold what they have not acknowledged', async () => {
    objects.set('/api/queues/v/q', { name: 'q', type: 'classic', consumers: 2 });
    const res = await editQueue({ name: 'q', draft: queueDraft });
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toMatch(/2 consumers\. Stop them first/);
    expect(writes).toEqual([]);
  });

  it('for exclusive queues and streams', async () => {
    objects.set('/api/queues/v/q', { name: 'q', type: 'classic', exclusive: true });
    expect((await editQueue({ name: 'q', draft: queueDraft })).statusCode).toBe(409);
    await app?.close();
    objects.set('/api/queues/v/q', { name: 'q', type: 'stream' });
    expect((await editQueue({ name: 'q', draft: queueDraft })).statusCode).toBe(409);
    expect(writes).toEqual([]);
  });

  it('when the new name is taken', async () => {
    objects.set('/api/queues/v/taken', { name: 'taken' });
    const res = await editQueue({ name: 'taken', draft: queueDraft });
    expect(res.statusCode).toBe(409);
    expect(writes).toEqual([]);
  });

  it('for an invalid definition', async () => {
    const res = await editQueue({ name: 'q', draft: { ...queueDraft, durable: false } });
    expect(res.statusCode).toBe(400);
    expect(writes).toEqual([]);
  });

  it('on a read-only server', async () => {
    const res = await editQueue({ name: 'q', draft: queueDraft }, { RABBIT_UI_READ_ONLY: 'true' });
    expect(res.statusCode).toBe(403);
    expect(writes).toEqual([]);
  });
});

describe('editing an exchange', () => {
  it('refuses built-in exchanges', async () => {
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/exchanges/v/amq.topic/edit`,
      payload: { name: 'amq.topic', draft: exchangeDraft },
    });
    expect(res.statusCode).toBe(409);
    expect(writes).toEqual([]);
  });

  it('starts a job that the caller can follow', async () => {
    objects.set('/api/exchanges/v/x/bindings/source', []);
    objects.set('/api/exchanges/v/x/bindings/destination', []);
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/exchanges/v/x/edit`,
      payload: { name: 'x', draft: exchangeDraft },
    });
    expect(res.statusCode).toBe(202);
    const job = res.json<{ id: string; steps: { label: string }[] }>();
    expect(job.steps.map((step) => step.label)).toEqual(['Delete exchange x', 'Create exchange x']);
    await expect
      .poll(async () => (await server.inject({ url: `${base}/edits/${job.id}` })).json().status)
      .toBe('done');
    expect(writes).toEqual(['DELETE /api/exchanges/v/x', 'PUT /api/exchanges/v/x']);
  });
});

describe('RecreateJobs', () => {
  const head = { object: 'queue', vhost: 'v', name: 'q', newName: 'q' } as const;

  it('shows a job only to whoever started it', () => {
    const jobs = new RecreateJobs();
    const job = jobs.start('alice', head, []);
    expect(jobs.get('alice', job.id)).toBe(job);
    expect(() => jobs.get('bob', job.id)).toThrow(/not known/);
  });

  it('forgets finished jobs after a while', () => {
    let now = 0;
    const jobs = new RecreateJobs(() => now);
    const job = jobs.start('alice', head, []);
    jobs.finish(job);
    now += 16 * 60_000;
    expect(() => jobs.get('alice', job.id)).toThrow(/not known/);
  });

  it('runs a few at a time', () => {
    const jobs = new RecreateJobs();
    for (let index = 0; index < 3; index++) {
      jobs.start('alice', head, []);
    }
    expect(() => jobs.start('alice', head, [])).toThrow(/running already/);
  });
});
