/**
 * The AMQP-based message tools against the fixture broker from dev/docker-compose.yml
 * (`pnpm broker:up`): stream reader, live tail and move. Override with RABBIT_UI_IT_URL
 * and RABBIT_UI_IT_AMQP_URL.
 */
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import type { StreamReadResult } from '@rabbit-ui/core/messages/contract.dto';
import type { TailEvent } from '@rabbit-ui/core/messages/tail.dto';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const amqpUrl = process.env.RABBIT_UI_IT_AMQP_URL ?? 'amqp://localhost:5672';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
const vhost = 'shop';
const POLL_MS = 250;
const WAIT_MS = 15_000;

let app: FastifyInstance;
let base: string;

beforeAll(async () => {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: managementUrl,
      RABBIT_UI_AMQP_URL: amqpUrl,
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/none',
    },
  });
  app = await buildApp({ config, logger: false });
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/connections/default/messages`;
});
afterAll(() => app.close());

const post = async (path: string, body: object) => {
  const res = await fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as unknown };
};

const publish = (exchange: string, routingKey: string, payload: string, headers = {}) =>
  admin.publish(vhost, exchange, {
    properties: { headers },
    routing_key: routingKey,
    payload,
    payload_encoding: 'string',
  });

async function until<TValue>(
  read: () => Promise<TValue>,
  done: (value: TValue) => boolean,
): Promise<TValue> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > deadline) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

describe('stream reader', () => {
  const stream = 'it.srv.stream';
  beforeAll(async () => {
    await admin.createQueue(vhost, stream, {
      durable: true,
      arguments: { 'x-queue-type': 'stream' },
    });
    for (let index = 0; index < 5; index++) {
      await publish('', stream, `{"n":${index}}`, { kind: index % 2 === 0 ? 'even' : 'odd' });
    }
  });
  afterAll(() => admin.deleteQueue(vhost, stream));

  const read = async (body: object) =>
    (await post('stream', { vhost: vhost, queue: stream, ...body })).body as StreamReadResult;

  it('reads pages from the first offset without changing the stream', async () => {
    const first = await read({ offset: { kind: 'first' }, count: 2 });
    expect(first.messages.map((message) => message.offset)).toEqual([0, 1]);
    expect(first).toMatchObject({ stoppedBy: 'count', nextOffset: 2 });
    expect(first.messages[0]).toMatchObject({
      payload: '{"n":0}',
      properties: { headers: { kind: 'even' } },
    });
    const rest = await read({ offset: { kind: 'offset', value: 2 }, count: 10 });
    expect(rest.messages.map((message) => message.offset)).toEqual([2, 3, 4]);
    expect(rest.stoppedBy).toBe('end');
    const again = await read({ offset: { kind: 'first' }, count: 10 });
    expect(again.messages).toHaveLength(5);
  });

  it('filters by header and payload while scanning', async () => {
    const odd = await read({
      offset: { kind: 'first' },
      count: 10,
      filter: { header: { key: 'kind', value: 'odd' } },
    });
    expect(odd.messages.map((message) => message.offset)).toEqual([1, 3]);
    expect(odd.scanned).toBe(5);
    const text = await read({ offset: { kind: 'first' }, count: 10, filter: { text: '"N":4' } });
    expect(text.messages.map((message) => message.offset)).toEqual([4]);
  });

  it('starts at a timestamp', async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    expect(
      (await read({ offset: { kind: 'timestamp', value: future }, count: 10 })).messages,
    ).toEqual([]);
    const past = new Date(Date.now() - 60 * 60_000).toISOString();
    expect(
      (await read({ offset: { kind: 'timestamp', value: past }, count: 10 })).messages,
    ).toHaveLength(5);
  });
});

describe('live tail', () => {
  const exchange = 'it.srv.tail';
  beforeAll(() => admin.createExchange(vhost, exchange, { type: 'topic', durable: false }));
  afterAll(() => admin.deleteExchange(vhost, exchange));

  it('streams routed messages and removes its queue when the client leaves', async () => {
    const abort = new AbortController();
    const res = await fetch(`${base}/tail?vhost=${vhost}&exchange=${exchange}&pattern=a.%23`, {
      signal: abort.signal,
    });
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    const events: TailEvent[] = [];
    let buffer = '';
    const next = async (type: TailEvent['type']) => {
      for (;;) {
        const found = events.find((event) => event.type === type);
        if (found) {
          events.splice(events.indexOf(found), 1);
          return found;
        }
        const { value } = await reader.read();
        buffer += value ?? '';
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop()!;
        for (const block of blocks) {
          const data = block.split('\n').find((line) => line.startsWith('data: '));
          if (data) {
            events.push(JSON.parse(data.slice(6)) as TailEvent);
          }
        }
      }
    };

    const started = await next('started');
    expect(started).toMatchObject({ type: 'started', queue: expect.stringMatching(/^amq\.gen-/) });
    const queue = (started as Extract<TailEvent, { type: 'started' }>).queue;
    await publish(exchange, 'b.ignored', 'no');
    await publish(exchange, 'a.one', 'yes');
    expect(await next('message')).toMatchObject({
      message: { routing_key: 'a.one', payload: 'yes', exchange },
    });

    abort.abort();
    const remaining = await until(
      () => admin.queues(vhost, { columns: ['name'] }),
      (qs) => !qs.some((listed) => listed.name === queue),
    );
    expect(remaining.map((queue) => queue.name)).not.toContain(queue);
  });
});

describe('move', () => {
  const from = 'it.srv.move.from';
  const to = 'it.srv.move.to';
  beforeAll(async () => {
    await admin.createQueue(vhost, from, {
      durable: true,
      arguments: { 'x-queue-type': 'classic' },
    });
    await admin.createQueue(vhost, to, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
  });
  afterAll(async () => {
    await admin.deleteQueue(vhost, from);
    await admin.deleteQueue(vhost, to);
  });

  it('moves every ready message with a shovel that deletes itself', async () => {
    for (let index = 0; index < 3; index++) {
      await publish('', from, `m${index}`, { 'x-test': index });
    }
    const res = await post('move', {
      vhost: vhost,
      queue: from,
      destination: { kind: 'queue', queue: to },
    });
    expect(res.status).toBe(200);
    const { shovel } = res.body as { shovel: string };
    const shovels = await until(
      () => admin.parameters('shovel', vhost),
      (ps) => !ps.some((parameter) => parameter.name === shovel),
    );
    expect(shovels.map((shovel) => shovel.name)).not.toContain(shovel);
    const moved = await admin.getMessages(vhost, to, {
      count: 10,
      ackmode: 'ack_requeue_false',
      encoding: 'auto',
    });
    expect(moved.map((gotMessage) => gotMessage.payload)).toEqual(['m0', 'm1', 'm2']);
    expect(moved[2]?.properties).toMatchObject({ headers: { 'x-test': 2 } });
  });

  it('refuses a destination that does not exist instead of declaring it', async () => {
    const res = await post('move', {
      vhost: vhost,
      queue: from,
      destination: { kind: 'queue', queue: 'it.srv.move.nowhere' },
    });
    expect(res.status).toBe(400);
    await expect(admin.queue(vhost, 'it.srv.move.nowhere')).rejects.toMatchObject({
      kind: 'not_found',
    });
  });
});
