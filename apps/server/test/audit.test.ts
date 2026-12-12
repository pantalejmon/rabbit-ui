import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditEntry, AuditPage } from '@rabbit-ui/core/platform/audit-contract.dto';
import { buildApp } from '../src/app.js';
import { AuditLog } from '../src/platform/audit.log.js';
import { hashPassword } from '../src/platform/auth/password-hash.util.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { ConfigError } from '../src/platform/config/config.error.js';

const silent = { info() {}, warn() {}, error() {} } as unknown as ConstructorParameters<
  typeof AuditLog
>[0]['log'];

const entry = (sequence: number): AuditEntry => ({
  at: new Date(sequence).toISOString(),
  user: 'alice',
  connection: 'a',
  action: 'queue.purge',
  target: { vhost: '/', name: `q${sequence}` },
  ok: true,
  ms: 1,
});

describe('AuditLog', () => {
  it('keeps the most recent entries, newest first', () => {
    const log = new AuditLog({ log: silent, capacity: 3 });
    [1, 2, 3, 4].forEach((sequence) => log.record(entry(sequence)));
    expect(log.recent().map((recorded) => recorded.target.name)).toEqual(['q4', 'q3', 'q2']);
    expect(log.recent(1).map((recorded) => recorded.target.name)).toEqual(['q4']);
  });

  it('appends JSON lines in order to a file only its owner can read', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-audit-')), 'audit.jsonl');
    const log = new AuditLog({ log: silent, file });
    [1, 2, 3].forEach((sequence) => log.record(entry(sequence)));
    await log.flushed();
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    expect(lines.map((line) => (JSON.parse(line) as AuditEntry).target.name)).toEqual([
      'q1',
      'q2',
      'q3',
    ]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('refuses to start when the file cannot be written', () => {
    expect(() => new AuditLog({ log: silent, file: '/nonexistent-dir/audit.jsonl' })).toThrow(
      ConfigError,
    );
  });
});

describe('audit over HTTP', () => {
  let broker: Server;
  let app: FastifyInstance;
  const headers: Record<string, { cookie: string; 'x-csrf-token': string }> = {};

  beforeAll(async () => {
    broker = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      const path = req.url!.split('?')[0]!;
      if (req.method === 'GET' && path === '/api/policies/%2F') {
        return res.end(
          JSON.stringify([{ name: 'ttl', vhost: '/', pattern: '^old', definition: {} }]),
        );
      }
      if (req.method === 'DELETE' && path.endsWith('/broken')) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: 'bad_request', reason: 'nope' }));
      }
      res.statusCode = req.method === 'GET' ? 404 : 204;
      res.end(req.method === 'GET' ? JSON.stringify({ error: 'not_found', reason: 'x' }) : '');
    });
    await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
    const hash = await hashPassword('pw');
    const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-audit-')), 'c.yaml');
    writeFileSync(
      file,
      `
auth:
  mode: basic
  users: [{ username: alice, passwordHash: '${hash}' }, { username: bob, passwordHash: '${hash}' }]
access:
  rules: [{ role: admin, users: [alice] }, { role: editor, users: [bob] }]
connections:
  - { id: a, name: A, managementUrl: '${url}', username: u, password: p }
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
      headers[name] = {
        cookie: String(res.headers['set-cookie']).split(';')[0]!,
        'x-csrf-token': res.json().csrfToken,
      };
    }
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => broker.close(() => resolve()));
  });

  const latest = async (): Promise<AuditEntry> =>
    (await app.inject({ url: '/api/audit', headers: headers.alice })).json<AuditPage>().entries[0]!;

  it('records who changed what, where and with what result', async () => {
    await app.inject({
      method: 'PUT',
      url: '/api/connections/a/policies/%2F/ttl',
      headers: headers.bob,
      payload: { pattern: '^new', definition: { 'message-ttl': 1000 } },
    });
    expect(await latest()).toMatchObject({
      user: 'bob',
      connection: 'a',
      vhost: '/',
      action: 'policy.set',
      target: { vhost: '/', name: 'ttl', pattern: '^new' },
      ok: true,
      before: { name: 'ttl', pattern: '^old' },
      after: { pattern: '^new', definition: { 'message-ttl': 1000 } },
    });
  });

  it('records failed writes with the reason', async () => {
    await app.inject({
      method: 'DELETE',
      url: '/api/connections/a/queues/%2F/broken',
      headers: headers.bob,
    });
    const recorded = await latest();
    expect(recorded).toMatchObject({ action: 'queue.delete', ok: false });
    expect(recorded.error).toBeTruthy();
  });

  it('masks shovel passwords in the recorded definition', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/connections/a/shovels/%2F/move-it',
      headers: headers.bob,
      payload: {
        value: {
          'src-protocol': 'amqp091',
          'src-uri': 'amqp://shovel:s3cret@source-host',
          'src-queue': 'in',
          'dest-protocol': 'amqp091',
          'dest-uri': 'amqp://shovel:s3cret@dest-host',
          'dest-queue': 'out',
        },
      },
    });
    expect(res.statusCode).toBe(200);
    const recorded = await latest();
    expect(recorded.action).toBe('shovel.save');
    expect(JSON.stringify(recorded)).not.toContain('s3cret');
    expect(recorded.after).toMatchObject({ 'src-uri': 'amqp://shovel:***@source-host' });
  });

  it('shows the audit log to admins only', async () => {
    const res = await app.inject({ url: '/api/audit', headers: headers.bob });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('access_denied');
    const page = (await app.inject({ url: '/api/audit?limit=1', headers: headers.alice })).json();
    expect(page.entries).toHaveLength(1);
    expect(page.capacity).toBe(1000);
  });
});
