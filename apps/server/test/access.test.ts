import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/platform/auth/password-hash.util.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

/** A broker that allows everything – so whatever is refused, rabbit-ui refused it. */
let broker: Server;
let brokerUrl: string;
let brokerWrites = 0;

beforeAll(async () => {
  broker = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'GET') {
      brokerWrites++;
    }
    const path = req.url!.split('?')[0]!;
    if (path.endsWith('/publish')) {
      return res.end(JSON.stringify({ routed: true }));
    }
    if (path === '/api/exchanges') {
      return res.end('[]');
    }
    if (path === '/api/definitions') {
      return res.end(JSON.stringify({ rabbit_version: '4.1.0' }));
    }
    res.statusCode = req.method === 'GET' ? 404 : 204;
    res.end(req.method === 'GET' ? JSON.stringify({ error: 'not_found', reason: 'x' }) : '');
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => broker.close(() => resolve())));

function load(yaml: string) {
  const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-access-')), 'c.yaml');
  writeFileSync(file, yaml);
  return loadConfig({ configPath: file, env: { RABBIT_UI_STATIC_DIR: '/nonexistent' } });
}

describe('access config', () => {
  it('lets everyone do everything when there is no access section', () => {
    expect(load('').access).toEqual({ defaultRole: 'admin', rules: [] });
  });

  it('makes viewers of everyone not named once there is one', () => {
    expect(load('access: {}').access).toEqual({ defaultRole: 'viewer', rules: [] });
  });

  it('rejects unknown roles and rules that name nobody', () => {
    expect(() => load('access: { rules: [{ role: root, users: [a] }] }')).toThrow(/role/);
    expect(() => load('access: { rules: [{ role: admin }] }')).toThrow(/users or groups/);
    expect(() => load('access: { rules: [{ role: admin, users: [] }] }')).toThrow(
      /users or groups/,
    );
  });
});

describe('roles over HTTP', () => {
  let app: FastifyInstance;
  const cookies: Record<string, { cookie: string; 'x-csrf-token': string }> = {};

  beforeAll(async () => {
    const hash = await hashPassword('pw');
    const users = ['alice', 'bob', 'carol', 'dave']
      .map(
        (username) =>
          `{ username: ${username}, passwordHash: '${hash}'${username === 'dave' ? ', groups: [ops]' : ''} }`,
      )
      .join(', ');
    const config = load(`
auth:
  mode: basic
  users: [${users}]
access:
  rules:
    - { role: admin, users: [alice] }
    - { role: operator, users: [carol], connections: [a] }
    - { role: editor, groups: [ops] }
connections:
  - { id: a, name: A, managementUrl: '${brokerUrl}', username: u, password: p }
  - { id: b, name: B, managementUrl: '${brokerUrl}', username: u, password: p }
`);
    app = await buildApp({ config, logger: false });
    for (const name of ['alice', 'bob', 'carol', 'dave']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: name, password: 'pw' },
      });
      cookies[name] = {
        cookie: String(res.headers['set-cookie']).split(';')[0]!,
        'x-csrf-token': res.json().csrfToken,
      };
    }
  });

  afterAll(() => app.close());

  const publish = (user: string, conn: string) =>
    app.inject({
      method: 'POST',
      url: `/api/connections/${conn}/messages/publish`,
      headers: cookies[user],
      payload: {
        vhost: '/',
        exchange: '',
        messages: [{ properties: {}, routing_key: 'q', payload: 'x', payload_encoding: 'string' }],
      },
    });

  it('tells the UI each role: per connection, and for what belongs to none', async () => {
    const list = async (user: string) =>
      (await app.inject({ url: '/api/connections', headers: cookies[user] })).json<
        ConnectionSummary[]
      >();
    expect((await list('carol')).map((connection) => [connection.id, connection.role])).toEqual([
      ['a', 'operator'],
      ['b', 'viewer'],
    ]);
    const session = await app.inject({ url: '/api/auth/session', headers: cookies.carol });
    expect(session.json().role).toBe('viewer');
    expect((await list('dave')).map((connection) => connection.role)).toEqual(['editor', 'editor']);
  });

  it('refuses a write the role does not allow, before it reaches the broker', async () => {
    const before = brokerWrites;
    const res = await publish('bob', 'a');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({
      error: 'access_denied',
      message: 'Your role on "a" is viewer; this needs operator.',
    });
    expect(brokerWrites).toBe(before);
  });

  it('applies connection-specific rules only on those connections', async () => {
    expect((await publish('carol', 'a')).statusCode).toBe(200);
    expect((await publish('carol', 'b')).statusCode).toBe(403);
  });

  it('keeps topology changes from operators and gives them to group members', async () => {
    const createQueue = (user: string) =>
      app.inject({
        method: 'PUT',
        url: '/api/connections/a/queues/%2F/new-queue',
        headers: cookies[user],
        payload: {},
      });
    expect((await createQueue('carol')).statusCode).toBe(403);
    expect((await createQueue('dave')).statusCode).toBe(201);
  });

  it('keeps definitions, which hold password hashes, to admins', async () => {
    const exportAs = (user: string) =>
      app.inject({ url: '/api/connections/a/definitions', headers: cookies[user] });
    expect((await exportAs('dave')).statusCode).toBe(403);
    expect((await exportAs('alice')).statusCode).toBe(200);
  });

  it('lets only admins of all connections change connection settings', async () => {
    const remove = (user: string) =>
      app.inject({ method: 'DELETE', url: '/api/connections/b', headers: cookies[user] });
    const res = await remove('dave');
    expect(res.statusCode).toBe(403);
    expect(res.json().message).toBe('Your role is editor; this needs admin.');
    // Allowed past the role check; refused because config-file connections cannot be removed.
    expect((await remove('alice')).json().error).not.toBe('access_denied');
  });
});
