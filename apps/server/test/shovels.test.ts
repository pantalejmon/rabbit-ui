import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { classifyConnectError } from '../src/modules/shovels/connect-error.logic.js';

/** Fake broker storing shovel parameters in memory. */
const params = new Map<string, Record<string, unknown>>();
const calls: string[] = [];
let monitoring = true;
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  broker = createServer(async (req, res) => {
    const url = decodeURIComponent(req.url!.split('?')[0]!);
    calls.push(`${req.method} ${url}`);
    res.setHeader('content-type', 'application/json');
    const body = await new Promise<string>((resolve) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => resolve(body));
    });
    const send = (status: number, data?: unknown) => {
      res.statusCode = status;
      res.end(data === undefined ? '' : JSON.stringify(data));
    };
    let match: RegExpExecArray | null;
    if (url === '/api/parameters/shovel') {
      return send(
        200,
        [...params.entries()].map(([key, value]) => ({
          vhost: key.split('|')[0],
          name: key.split('|')[1],
          component: 'shovel',
          value,
        })),
      );
    }
    if ((match = /^\/api\/parameters\/shovel\/([^/]+)\/([^/]+)$/.exec(url))) {
      const key = `${match[1]}|${match[2]}`;
      if (req.method === 'GET') {
        return params.has(key)
          ? send(200, { name: match[2], vhost: match[1], value: params.get(key) })
          : send(404, { error: 'not_found', reason: 'Not Found' });
      }
      if (req.method === 'PUT') {
        params.set(key, JSON.parse(body).value);
        return send(201);
      }
      if (req.method === 'DELETE') {
        params.delete(key);
        return send(204);
      }
    }
    if (url === '/api/shovels') {
      if (!monitoring) {
        return send(401, { error: 'not_authorised', reason: 'Not monitor user' });
      }
      return send(
        200,
        [...params.keys()]
          .filter((key) => key.endsWith('|a'))
          .map((key) => ({
            vhost: key.split('|')[0],
            name: 'a',
            type: 'dynamic',
            state: 'running',
          })),
      );
    }
    if (/^\/api\/shovels\/vhost\/[^/]+\/[^/]+\/restart$/.test(url)) {
      return send(204);
    }
    if (url === '/api/vhosts/v') {
      return send(200, { name: 'v' });
    }
    if (url === '/api/queues/v/src') {
      return send(200, { name: 'src', vhost: 'v' });
    }
    send(404, { error: 'not_found', reason: 'Not Found' });
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

beforeEach(() => {
  params.clear();
  calls.length = 0;
  monitoring = true;
  params.set('v|a', {
    'src-uri': 'amqp:///v',
    'src-queue': 'src',
    'dest-uri': 'amqp://ops:s3cret@remote:5672/%2F',
    'dest-queue': 'dst',
  });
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
  app = await buildApp({ config, logger: false });
  return app;
}

const base = '/api/connections/default/shovels';

describe('shovel routes', () => {
  it('lists shovels with passwords redacted', async () => {
    const server = await start();
    const res = await server.inject(base);
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('s3cret');
    expect(res.json()).toMatchObject({
      definitionsAvailable: true,
      statusAvailable: true,
      rows: [
        {
          name: 'a',
          state: 'running',
          definition: { 'dest-uri': 'amqp://ops:***@remote:5672/%2F' },
        },
      ],
    });
  });

  it('degrades with a note when status is not permitted', async () => {
    monitoring = false;
    const server = await start();
    const res = (await server.inject(base)).json();
    expect(res.statusAvailable).toBe(false);
    expect(res.rows[0].state).toBe('unknown');
    expect(res.notes[0]).toMatch(/monitoring/);
  });

  it('restores masked passwords when saving', async () => {
    const server = await start();
    const redacted = (await server.inject(base)).json().rows[0].definition;
    const res = await server.inject({
      method: 'PUT',
      url: `${base}/v/a`,
      payload: { value: { ...redacted, 'ack-mode': 'on-publish' } },
    });
    expect(res.json()).toEqual({ ok: true, created: false });
    expect(params.get('v|a')).toMatchObject({
      'dest-uri': 'amqp://ops:s3cret@remote:5672/%2F',
      'ack-mode': 'on-publish',
    });
  });

  it('refuses unknown masked passwords and invalid definitions', async () => {
    const server = await start();
    const unknown = await server.inject({
      method: 'PUT',
      url: `${base}/v/new`,
      payload: {
        value: {
          'src-uri': 'amqp://',
          'src-queue': 'q',
          'dest-uri': 'amqp://x:***@elsewhere',
          'dest-queue': 'd',
        },
      },
    });
    expect(unknown.statusCode).toBe(400);
    expect(JSON.stringify(unknown.json())).toMatch(/Password for .* is unknown/);

    const invalid = await server.inject({
      method: 'PUT',
      url: `${base}/v/bad`,
      payload: { value: { 'src-uri': 'amqp://', 'src-queue': 'q' } },
    });
    expect(invalid.statusCode).toBe(400);
    expect(JSON.stringify(invalid.json())).toMatch(/Destination URI is required/);
    expect(params.has('v|bad')).toBe(false);
  });

  it('restarts and deletes', async () => {
    const server = await start();
    expect((await server.inject({ method: 'POST', url: `${base}/v/a/restart` })).statusCode).toBe(
      204,
    );
    expect(calls).toContain('DELETE /api/shovels/vhost/v/a/restart');
    expect((await server.inject({ method: 'DELETE', url: `${base}/v/a` })).statusCode).toBe(204);
    expect(params.has('v|a')).toBe(false);
  });

  it('blocks writes in read-only mode', async () => {
    const server = await start({ RABBIT_UI_READ_ONLY: 'true' });
    const res = await server.inject({ method: 'DELETE', url: `${base}/v/a` });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'read_only' });
    expect(params.has('v|a')).toBe(true);
  });

  it('checks local endpoints through the management API', async () => {
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/check`,
      payload: {
        vhost: 'v',
        value: {
          'src-uri': 'amqp:///v',
          'src-queue': 'src',
          'dest-uri': 'amqp:///v',
          'dest-queue': 'missing',
          'dest-predeclared': true,
        },
      },
    });
    const steps = res.json().steps as Array<{ endpoint: string; check: string; status: string }>;
    expect(steps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ endpoint: 'source', check: 'queue', status: 'ok' }),
        expect.objectContaining({ endpoint: 'destination', check: 'queue', status: 'fail' }),
      ]),
    );
  });

  it('reports unreachable remote endpoints', async () => {
    const server = await start();
    const res = await server.inject({
      method: 'POST',
      url: `${base}/check`,
      payload: {
        vhost: 'v',
        value: {
          'src-uri': 'amqp://u:p@127.0.0.1:1',
          'src-queue': 'q',
          'dest-uri': 'amqp:///v',
          'dest-queue': 'src',
        },
      },
    });
    expect(res.json().steps[0]).toMatchObject({
      endpoint: 'source',
      check: 'connect',
      status: 'fail',
      message: expect.stringMatching(/refused/),
    });
  });
});

describe('classifyConnectError', () => {
  const classify = (message: string, code?: string) =>
    classifyConnectError(Object.assign(new Error(message), code ? { code } : {}), 'h:5672', 'v');
  it('maps amqplib and socket errors', () => {
    expect(
      classify(
        'Handshake terminated by server: 403 (ACCESS-REFUSED) with message "ACCESS_REFUSED - Login was refused"',
      ).message,
    ).toMatch(/Authentication/);
    expect(classify('Expected ConnectionOpenOk; got <ConnectionClose channel:0>').message).toMatch(
      /Vhost "v"/,
    );
    expect(classify('getaddrinfo ENOTFOUND h', 'ENOTFOUND').message).toMatch(/resolved/);
    expect(classify('connect ECONNREFUSED', 'ECONNREFUSED').message).toMatch(/refused/);
    expect(
      classify('self-signed certificate in certificate chain', 'SELF_SIGNED_CERT_IN_CHAIN')
        .tlsTrust,
    ).toBe(true);
    expect(classify('wrong version number').message).toMatch(/TLS handshake/);
  });
});
