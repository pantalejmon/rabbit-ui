import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

/** Fake broker answering the list endpoints a topology snapshot reads. */
let policymaker = true;
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

const SHOVEL = {
  name: 'to-archive',
  vhost: 'shop',
  component: 'shovel',
  value: { 'src-uri': 'amqp://', 'dest-uri': 'amqp://u:s3cret@archive/%2F', 'src-queue': 'q' },
};

beforeAll(async () => {
  broker = createServer((req, res) => {
    const url = decodeURIComponent(req.url!.split('?')[0]!);
    res.setHeader('content-type', 'application/json');
    const send = (status: number, data: unknown) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    const denied = () => send(401, { error: 'not_authorised', reason: 'Not management user' });
    switch (url) {
      case '/api/exchanges/shop':
        return send(200, [
          {
            name: 'orders',
            vhost: 'shop',
            type: 'topic',
            durable: true,
            auto_delete: false,
            internal: false,
            arguments: {},
          },
        ]);
      case '/api/queues/shop':
        return send(200, [
          {
            name: 'q',
            vhost: 'shop',
            durable: true,
            auto_delete: false,
            exclusive: false,
            arguments: {},
          },
          {
            name: 'amq.gen-reply',
            vhost: 'shop',
            durable: false,
            auto_delete: true,
            exclusive: true,
            arguments: {},
          },
        ]);
      case '/api/bindings/shop':
        return send(200, [
          {
            source: 'orders',
            vhost: 'shop',
            destination: 'q',
            destination_type: 'queue',
            routing_key: '#',
            arguments: {},
            properties_key: '%23',
          },
        ]);
      case '/api/policies/shop':
        return policymaker ? send(200, []) : denied();
      case '/api/parameters':
        return policymaker
          ? send(200, [SHOVEL, { ...SHOVEL, vhost: 'other', name: 'elsewhere' }])
          : denied();
      default:
        return send(404, { error: 'not_found', reason: 'Not Found' });
    }
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

beforeEach(() => {
  policymaker = true;
});
afterEach(async () => {
  await app?.close();
  app = undefined;
});
afterAll(() => new Promise<void>((resolve) => broker.close(() => resolve())));

async function snapshot() {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: brokerUrl,
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/none',
    },
  });
  app = await buildApp({ config, logger: false });
  return app.inject('/api/connections/default/definitions/snapshot?vhost=shop');
}

describe('definitions snapshot', () => {
  it('returns the vhost topology shaped like a definitions export, passwords masked', async () => {
    const res = await snapshot();
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('s3cret');
    const { definitions, notes } = res.json();
    expect(notes).toEqual([]);
    expect(definitions.bindings[0]).not.toHaveProperty('properties_key');
    expect(definitions.parameters).toEqual([
      { ...SHOVEL, value: { ...SHOVEL.value, 'dest-uri': 'amqp://u:***@archive/%2F' } },
    ]);
    expect(definitions.exchanges.map((exchange: { name: string }) => exchange.name)).toEqual([
      'orders',
    ]);
    // exclusive queues belong to a connection – a definitions export never has them
    expect(definitions.queues).toEqual([
      { name: 'q', vhost: 'shop', durable: true, auto_delete: false, arguments: {} },
    ]);
  });

  it('leaves out policies and parameters it may not read, and says why', async () => {
    policymaker = false;
    const { definitions, notes } = (await snapshot()).json();
    expect(definitions.policies).toEqual([]);
    expect(definitions.parameters).toEqual([]);
    expect(notes).toEqual([
      expect.stringContaining('Policies are left out'),
      expect.stringContaining('Runtime parameters'),
    ]);
  });
});
