import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';

/** Fake broker: runtime parameters by `component|vhost|name`, one policy, one link. */
const params = new Map<string, unknown>();
const calls: string[] = [];
let federationPlugin = true;
let broker: Server;
let brokerUrl: string;
let app: FastifyInstance | undefined;

const LINK = {
  id: 'abc',
  node: 'rabbit@b',
  vhost: 'v',
  upstream: 'from-a',
  type: 'exchange',
  exchange: 'orders',
  status: 'error',
  error: 'unknown_host',
  uri: 'amqp://rabbit-a',
};

beforeAll(async () => {
  broker = createServer(async (req, res) => {
    const url = decodeURIComponent(req.url!.split('?')[0]!);
    calls.push(`${req.method} ${url}`);
    res.setHeader('content-type', 'application/json');
    const body = await new Promise<string>((r) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => r(b));
    });
    const send = (status: number, data?: unknown) => {
      res.statusCode = status;
      res.end(data === undefined ? '' : JSON.stringify(data));
    };
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/parameters\/([^/]+)(?:\/([^/]+))?$/.exec(url))) {
      const [, component, vhost] = m;
      return send(
        200,
        [...params.entries()]
          .map(([k, value]) => {
            const [c, v, name] = k.split('|');
            return { component: c, vhost: v, name, value };
          })
          .filter((p) => p.component === component && (!vhost || p.vhost === vhost)),
      );
    }
    if ((m = /^\/api\/parameters\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(url))) {
      const key = `${m[1]}|${m[2]}|${m[3]}`;
      if (req.method === 'GET') {
        return params.has(key)
          ? send(200, { component: m[1], vhost: m[2], name: m[3], value: params.get(key) })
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
    if (url === '/api/policies') {
      return send(200, [
        {
          name: 'fed',
          vhost: 'v',
          pattern: '^orders$',
          'apply-to': 'exchanges',
          priority: 0,
          definition: { 'federation-upstream': 'from-a' },
        },
      ]);
    }
    if (url === '/api/federation-links') {
      return federationPlugin ? send(200, [LINK]) : send(404, { error: 'Object Not Found' });
    }
    if (/^\/api\/federation-links\/vhost\/[^/]+\/[^/]+\/[^/]+\/restart$/.test(url)) {
      return send(204);
    }
    send(404, { error: 'not_found', reason: 'Not Found' });
  });
  await new Promise<void>((r) => broker.listen(0, '127.0.0.1', r));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

beforeEach(() => {
  params.clear();
  calls.length = 0;
  federationPlugin = true;
  params.set('federation-upstream|v|from-a', {
    uri: 'amqp://fed:s3cret@rabbit-a:5672/shop',
    exchange: 'orders',
  });
});
afterEach(async () => {
  await app?.close();
  app = undefined;
});
afterAll(() => new Promise<void>((r) => broker.close(() => r())));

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

const base = '/api/connections/default/federation';

describe('federation routes', () => {
  it('lists upstreams with passwords masked, their policies and links', async () => {
    const a = await start();
    const res = await a.inject(base);
    expect(res.body).not.toContain('s3cret');
    expect(res.json()).toMatchObject({
      upstreams: [
        {
          name: 'from-a',
          definition: { uri: 'amqp://fed:***@rabbit-a:5672/shop' },
          policies: [{ name: 'fed' }],
          links: [{ id: 'abc', status: 'error' }],
        },
      ],
      definitionsAvailable: true,
      linksAvailable: true,
      notes: [],
    });
  });

  it('lists the definitions with a note when the federation plugin is off', async () => {
    federationPlugin = false;
    const a = await start();
    expect((await a.inject(base)).json()).toMatchObject({
      upstreams: [{ name: 'from-a', links: [] }],
      linksAvailable: false,
      notes: [expect.stringContaining('rabbitmq_federation_management')],
    });
  });

  it('restores a masked password when an upstream is saved again', async () => {
    const a = await start();
    const definition = (await a.inject(base)).json().upstreams[0].definition;
    const res = await a.inject({
      method: 'PUT',
      url: `${base}/upstreams/v/from-a`,
      payload: { value: { ...definition, 'max-hops': 2 } },
    });
    expect(res.json()).toEqual({ ok: true, created: false });
    expect(params.get('federation-upstream|v|from-a')).toMatchObject({
      uri: 'amqp://fed:s3cret@rabbit-a:5672/shop',
      'max-hops': 2,
    });
  });

  it('refuses an upstream without a URI, or with a password it cannot restore', async () => {
    const a = await start();
    const missing = await a.inject({
      method: 'PUT',
      url: `${base}/upstreams/v/new`,
      payload: { value: { exchange: 'x' } },
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.body).toMatch(/Upstream URI is required/);
    const unknown = await a.inject({
      method: 'PUT',
      url: `${base}/upstreams/v/new`,
      payload: { value: { uri: 'amqp://x:***@elsewhere' } },
    });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.body).toMatch(/Password for .* is unknown/);
    expect(params.has('federation-upstream|v|new')).toBe(false);
  });

  it('saves a set and refuses the reserved name "all"', async () => {
    const a = await start();
    const saved = await a.inject({
      method: 'PUT',
      url: `${base}/upstream-sets/v/pair`,
      payload: { value: [{ upstream: 'from-a' }, { upstream: 'later', exchange: 'x' }] },
    });
    expect(saved.json()).toEqual({ ok: true, created: true });
    expect(params.get('federation-upstream-set|v|pair')).toEqual([
      { upstream: 'from-a' },
      { upstream: 'later', exchange: 'x' },
    ]);
    const all = await a.inject({
      method: 'PUT',
      url: `${base}/upstream-sets/v/all`,
      payload: { value: [{ upstream: 'from-a' }] },
    });
    expect(all.statusCode).toBe(400);
    expect(all.body).toMatch(/reserved/);
  });

  it('restarts a link and deletes upstreams and sets', async () => {
    const a = await start();
    const restart = await a.inject({
      method: 'POST',
      url: `${base}/links/v/${encodeURIComponent('rabbit@b')}/abc/restart`,
    });
    expect(restart.statusCode).toBe(204);
    expect(calls).toContain('DELETE /api/federation-links/vhost/v/abc/rabbit@b/restart');
    params.set('federation-upstream-set|v|pair', [{ upstream: 'from-a' }]);
    for (const path of ['upstreams/v/from-a', 'upstream-sets/v/pair']) {
      expect((await a.inject({ method: 'DELETE', url: `${base}/${path}` })).statusCode).toBe(204);
    }
    expect(params.size).toBe(0);
  });

  it('blocks every write on a read-only connection', async () => {
    const a = await start({ RABBIT_UI_READ_ONLY: 'true' });
    const writes = [
      { method: 'PUT' as const, url: `${base}/upstreams/v/from-a`, payload: { value: {} } },
      { method: 'DELETE' as const, url: `${base}/upstreams/v/from-a` },
      { method: 'PUT' as const, url: `${base}/upstream-sets/v/s`, payload: { value: [] } },
      { method: 'DELETE' as const, url: `${base}/upstream-sets/v/s` },
      { method: 'POST' as const, url: `${base}/links/v/n/abc/restart` },
    ];
    for (const w of writes) {
      const res = await a.inject(w);
      expect(res.statusCode, `${w.method} ${w.url}`).toBe(403);
    }
    expect(calls.filter((c) => !c.startsWith('GET'))).toEqual([]);
  });
});
