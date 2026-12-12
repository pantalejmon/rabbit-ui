import type { RequestLogPage } from '@rabbit-ui/core/platform/requests-contract.dto';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/platform/auth/password-hash.util.js';
import { runAs } from '../src/platform/call-origin.util.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { observedFetch } from '../src/platform/observed-fetch.util.js';
import type { ObservedCall } from '../src/platform/request-log.dto.js';
import { RequestLog } from '../src/platform/request.log.js';

const call = (path: string, over: Partial<ObservedCall> = {}): ObservedCall => ({
  at: '2026-12-12T10:00:00.000Z',
  method: 'GET',
  url: `http://broker:15672${path}`,
  status: 200,
  ms: 3,
  ...over,
});

const viewer = (name: string, over: { brokerUser?: string; seesAll?: boolean } = {}) => ({
  name,
  seesAll: false,
  ...over,
});

describe('RequestLog', () => {
  it('keeps the most recent calls, newest first, without scheme and host', () => {
    const log = new RequestLog(2);
    runAs({ by: 'alice' }, () => {
      ['/api/a', '/api/b', '/api/c?columns=name'].forEach((path) =>
        log.record('x', 'management', call(path), undefined),
      );
    });
    expect(log.visibleTo(viewer('alice')).map((entry) => entry.path)).toEqual([
      '/api/c?columns=name',
      '/api/b',
    ]);
  });

  it('shows a user their own calls and not another user’s', () => {
    const log = new RequestLog();
    runAs({ by: 'alice' }, () => log.record('x', 'management', call('/api/alice'), undefined));
    runAs({ by: 'bob' }, () => log.record('x', 'management', call('/api/bob'), undefined));
    expect(log.visibleTo(viewer('bob')).map((entry) => entry.path)).toEqual(['/api/bob']);
    expect(log.visibleTo(viewer('bob', { seesAll: true }))).toHaveLength(2);
  });

  it('shows background calls with shared credentials to everyone, with a login only to its user', () => {
    const log = new RequestLog();
    runAs({ background: 'Live topology' }, () => {
      log.record('x', 'management', call('/api/shared'), undefined);
      log.record('x', 'management', call('/api/carol'), 'carol');
    });
    expect(
      log.visibleTo(viewer('dave', { brokerUser: 'dave' })).map((entry) => entry.path),
    ).toEqual(['/api/shared']);
    expect(log.visibleTo(viewer('carol', { brokerUser: 'carol' }))).toHaveLength(2);
    expect(log.visibleTo(viewer('carol', { brokerUser: 'carol' }))[0]).not.toHaveProperty(
      'brokerUser',
    );
  });

  it('records calls made outside any request as rabbit-ui background work', () => {
    const log = new RequestLog();
    log.record('x', 'management', call('/api/start'), undefined);
    expect(log.visibleTo(viewer('anyone'))[0]).toMatchObject({ background: 'rabbit-ui' });
  });

  it('filters by failure and by connection', () => {
    const log = new RequestLog();
    runAs({ by: 'alice' }, () => {
      log.record('a', 'management', call('/api/ok'), undefined);
      log.record('a', 'management', call('/api/missing', { status: 404 }), undefined);
      log.record(
        'b',
        'prometheus',
        call('/metrics', { status: undefined, error: 'ECONNREFUSED' }),
        undefined,
      );
    });
    const alice = viewer('alice');
    expect(log.visibleTo(alice, { errorsOnly: true }).map((entry) => entry.path)).toEqual([
      '/metrics',
      '/api/missing',
    ]);
    expect(log.visibleTo(alice, { connectionId: 'a' })).toHaveLength(2);
  });
});

describe('observedFetch', () => {
  const respond = (status: number, body: string) => async () => new Response(body, { status });

  it('reports status and time and leaves the body to the caller', async () => {
    const seen: ObservedCall[] = [];
    const fetch = observedFetch(respond(200, '{"ok":1}'), (observedCall) =>
      seen.push(observedCall),
    );
    const res = await fetch('http://b/api/overview', { method: 'GET' });
    expect(await res.json()).toEqual({ ok: 1 });
    expect(seen[0]).toMatchObject({ method: 'GET', url: 'http://b/api/overview', status: 200 });
    expect(seen[0]).not.toHaveProperty('error');
  });

  it('takes the broker’s reason from an error body', async () => {
    const seen: ObservedCall[] = [];
    const body = JSON.stringify({ error: 'not_found', reason: 'Object Not Found' });
    const fetch = observedFetch(respond(404, body), (observedCall) => seen.push(observedCall));
    const res = await fetch('http://b/api/queues/%2F/x', { method: 'DELETE' });
    expect(await res.text()).toBe(body);
    expect(seen[0]).toMatchObject({ status: 404, error: 'Object Not Found' });
  });

  it('reports the code of a call that got no response, and still throws', async () => {
    const seen: ObservedCall[] = [];
    const refused = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    const fetch = observedFetch(
      async () => {
        throw refused;
      },
      (observedCall) => seen.push(observedCall),
    );
    await expect(fetch('http://b/api/overview', { method: 'GET' })).rejects.toBe(refused);
    expect(seen[0]).toMatchObject({ error: 'ECONNREFUSED' });
    expect(seen[0]).not.toHaveProperty('status');
  });
});

describe('requests over HTTP', () => {
  let broker: Server;
  let app: FastifyInstance;
  const headers: Record<string, { cookie: string }> = {};

  beforeAll(async () => {
    broker = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      if (req.url!.split('?')[0] === '/api/queues/%2F') {
        return res.end('[]');
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not_found', reason: 'no such thing' }));
    });
    await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
    const hash = await hashPassword('pw');
    const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-requests-')), 'c.yaml');
    writeFileSync(
      file,
      `
auth:
  mode: basic
  users: [{ username: alice, passwordHash: '${hash}' }, { username: bob, passwordHash: '${hash}' }]
access:
  rules: [{ role: admin, users: [alice] }, { role: editor, users: [bob] }]
connections:
  - { id: a, name: A, managementUrl: '${url}', username: u, password: secret-pw }
`,
    );
    const config = loadConfig({ configPath: file, env: { RABBIT_UI_STATIC_DIR: '/nonexistent' } });
    app = await buildApp({ config, logger: false });
    for (const name of ['alice', 'bob']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: name, password: 'pw' },
      });
      headers[name] = { cookie: String(res.headers['set-cookie']).split(';')[0]! };
    }
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => broker.close(() => resolve()));
  });

  const requestsOf = async (name: string, query = '') =>
    (
      await app.inject({ url: `/api/requests${query}`, headers: headers[name] })
    ).json<RequestLogPage>();

  it('attributes each call to the user whose request made it', async () => {
    await app.inject({ url: '/api/connections/a/queues?vhost=%2F', headers: headers.bob });
    await app.inject({
      url: '/api/connections/a/queue?vhost=%2F&name=gone',
      headers: headers.alice,
    });

    const bob = await requestsOf('bob');
    expect(bob.entries).toEqual([
      expect.objectContaining({
        connectionId: 'a',
        service: 'management',
        method: 'GET',
        path: expect.stringMatching(/^\/api\/queues\/%2F/),
        status: 200,
        by: 'bob',
      }),
    ]);
    const alice = await requestsOf('alice');
    expect(alice.entries.map((entry) => entry.by)).toEqual(['alice', 'bob']);
    expect(alice.entries[0]).toMatchObject({ status: 404, error: 'no such thing' });
  });

  it('filters failed calls and never returns credentials', async () => {
    const res = await app.inject({ url: '/api/requests?errors=true', headers: headers.alice });
    expect(res.json<RequestLogPage>().entries.every((entry) => entry.status === 404)).toBe(true);
    expect(res.body).not.toContain('secret-pw');
    expect(res.body.toLowerCase()).not.toContain('authorization');
  });

  it('needs a session', async () => {
    expect((await app.inject({ url: '/api/requests' })).statusCode).toBe(401);
  });
});
