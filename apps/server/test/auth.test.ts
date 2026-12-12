import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { buildApp } from '../src/app.js';
import { LoginThrottle } from '../src/platform/auth/login.throttle.js';
import {
  hashPassword,
  parsePasswordHash,
  verifyPassword,
} from '../src/platform/auth/password-hash.util.js';
import { SessionStore } from '../src/platform/auth/session.store.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { ConfigError } from '../src/platform/config/config.error.js';

const MINUTE_MS = 60_000;

function configFile(yaml: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-auth-')), 'c.yaml');
  writeFileSync(file, yaml);
  return file;
}

const load = (yaml: string, env: Record<string, string> = {}) =>
  loadConfig({ configPath: configFile(yaml), env });

let aliceHash: string;
beforeAll(async () => {
  aliceHash = await hashPassword('correct horse');
});

describe('password hashes', () => {
  it('verifies the password a hash was made from and nothing else', async () => {
    expect(await verifyPassword('correct horse', aliceHash)).toBe(true);
    expect(await verifyPassword('correct horsE', aliceHash)).toBe(false);
    expect(await verifyPassword('', aliceHash)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('correct horse')).not.toBe(aliceHash);
  });

  it('rejects malformed hashes and excessive costs instead of throwing', async () => {
    expect(await verifyPassword('x', 'plain-text-password')).toBe(false);
    expect(parsePasswordHash('scrypt$1000$8$1$c2FsdA==$a2V5')).toBeUndefined(); // N not a power of 2
    expect(parsePasswordHash(`scrypt$${2 ** 24}$8$1$c2FsdA==$a2V5`)).toBeUndefined();
    expect(parsePasswordHash('scrypt$16384$8$1$c2FsdA==$')).toBeUndefined();
    expect(parsePasswordHash(aliceHash)).toBeDefined();
  });
});

describe('SessionStore', () => {
  const store = (now: { t: number }, maxSessions = 10) =>
    new SessionStore({
      idleMs: 10 * MINUTE_MS,
      maxAgeMs: 60 * MINUTE_MS,
      maxSessions,
      now: () => now.t,
    });

  it('ends a session after the idle timeout', () => {
    const now = { t: 0 };
    const sessionStore = store(now);
    const { id } = sessionStore.create({ name: 'alice' });
    now.t = 9 * MINUTE_MS;
    expect(sessionStore.get(id)).toBeDefined();
    now.t = 20 * MINUTE_MS; // 11 minutes after the last request
    expect(sessionStore.get(id)).toBeUndefined();
  });

  it('ends an active session at its maximum age', () => {
    const now = { t: 0 };
    const sessionStore = store(now);
    const { id } = sessionStore.create({ name: 'alice' });
    for (now.t = 0; now.t <= 60 * MINUTE_MS; now.t += 5 * MINUTE_MS) {
      expect(sessionStore.get(id)).toBeDefined();
    }
    now.t = 61 * MINUTE_MS;
    expect(sessionStore.get(id)).toBeUndefined();
  });

  it('drops the oldest session when full and gives each a distinct id and token', () => {
    const now = { t: 0 };
    const sessionStore = store(now, 2);
    const first = sessionStore.create({ name: 'a' });
    const second = sessionStore.create({ name: 'b' });
    const third = sessionStore.create({ name: 'c' });
    expect(sessionStore.size).toBe(2);
    expect(sessionStore.get(first.id)).toBeUndefined();
    expect(sessionStore.get(second.id)?.principal.name).toBe('b');
    expect(new Set([second.id, third.id, second.csrfToken, third.csrfToken]).size).toBe(4);
  });

  it('forgets a deleted session at once', () => {
    const sessionStore = store({ t: 0 });
    const { id } = sessionStore.create({ name: 'a' });
    sessionStore.delete(id);
    expect(sessionStore.get(id)).toBeUndefined();
  });
});

describe('LoginThrottle', () => {
  const throttle = (now: { t: number }) =>
    new LoginThrottle({
      maxFailures: 3,
      windowMs: 15 * MINUTE_MS,
      maxClients: 2,
      now: () => now.t,
    });

  it('blocks a client after too many failures until the window ends', () => {
    const now = { t: 0 };
    const loginThrottle = throttle(now);
    loginThrottle.fail('1.1.1.1');
    loginThrottle.fail('1.1.1.1');
    expect(loginThrottle.retryAfterSeconds('1.1.1.1')).toBe(0);
    loginThrottle.fail('1.1.1.1');
    expect(loginThrottle.retryAfterSeconds('1.1.1.1')).toBe(15 * 60);
    expect(loginThrottle.retryAfterSeconds('2.2.2.2')).toBe(0);
    now.t = 15 * MINUTE_MS;
    expect(loginThrottle.retryAfterSeconds('1.1.1.1')).toBe(0);
  });

  it('forgets failures after a successful sign-in', () => {
    const loginThrottle = throttle({ t: 0 });
    loginThrottle.fail('1.1.1.1');
    loginThrottle.fail('1.1.1.1');
    loginThrottle.succeed('1.1.1.1');
    loginThrottle.fail('1.1.1.1');
    expect(loginThrottle.retryAfterSeconds('1.1.1.1')).toBe(0);
  });

  it('tracks a bounded number of clients', () => {
    const loginThrottle = throttle({ t: 0 });
    for (const ip of ['1', '2', '3']) {
      for (let index = 0; index < 3; index++) {
        loginThrottle.fail(ip);
      }
    }
    expect(loginThrottle.retryAfterSeconds('1')).toBe(0); // forgotten, the oldest
    expect(loginThrottle.retryAfterSeconds('3')).toBeGreaterThan(0);
  });
});

describe('auth config', () => {
  it('defaults to no authentication on loopback', () => {
    expect(loadConfig({ env: {} }).auth).toEqual({ mode: 'none', allowRemote: false });
    expect(loadConfig({ env: { RABBIT_UI_HOST: '::1' } }).auth.mode).toBe('none');
  });

  it('refuses to listen elsewhere without authentication', () => {
    expect(() => loadConfig({ env: { RABBIT_UI_HOST: '0.0.0.0' } })).toThrow(
      /Refusing to listen on 0\.0\.0\.0 without authentication/,
    );
    expect(() => loadConfig({ env: {}, overrides: { host: '192.168.1.5' } })).toThrow(ConfigError);
  });

  it('lets the operator vouch for an authenticating proxy', () => {
    const config = load('auth: { mode: none, allowRemote: true }', { RABBIT_UI_HOST: '0.0.0.0' });
    expect(config.auth).toEqual({ mode: 'none', allowRemote: true });
  });

  it('reads static users with hashes inline or from files, and session defaults', () => {
    const hashFile = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-hash-')), 'bob');
    writeFileSync(hashFile, `${aliceHash}\n`);
    const config = load(
      `auth:
  mode: basic
  users:
    - { username: alice, passwordHash: '${aliceHash}' }
    - { username: bob, passwordHashFile: ${hashFile} }`,
      { RABBIT_UI_HOST: '0.0.0.0' },
    );
    expect(config.auth).toEqual({
      mode: 'basic',
      users: [
        { username: 'alice', passwordHash: aliceHash },
        { username: 'bob', passwordHash: aliceHash },
      ],
      session: { idleTimeoutMinutes: 60, maxAgeHours: 12, secureCookie: 'auto' },
    });
  });

  it('rejects plain passwords, unusable hashes, duplicates and missing users', () => {
    expect(() => load('auth: { mode: basic, users: [{ username: a, password: x }] }')).toThrow(
      /password/,
    );
    expect(() => load('auth: { mode: basic, users: [{ username: a, passwordHash: x }] }')).toThrow(
      /is not one `rabbit-ui hash-password` produces/,
    );
    expect(() =>
      load(`auth:
  mode: basic
  users:
    - { username: a, passwordHash: '${aliceHash}' }
    - { username: a, passwordHash: '${aliceHash}' }`),
    ).toThrow(/"a" is listed twice/);
    expect(() => load('auth: { mode: basic, users: [] }')).toThrow(ConfigError);
    expect(() => load('auth: { mode: ldap }')).toThrow(ConfigError);
  });
});

describe('sessions over HTTP', () => {
  async function basicApp(extra = '', env: Record<string, string> = {}): Promise<FastifyInstance> {
    const config = load(
      `auth:
  mode: basic
  users: [{ username: alice, passwordHash: '${aliceHash}' }]
${extra}`,
      {
        RABBIT_UI_MANAGEMENT_URL: 'http://127.0.0.1:1',
        RABBIT_UI_STATIC_DIR: '/nonexistent',
        ...env,
      },
    );
    return buildApp({ config, logger: false });
  }

  const login = (app: FastifyInstance, password = 'correct horse', headers = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password },
      headers,
    });

  const cookieOf = (res: LightMyRequestResponse) =>
    String(res.headers['set-cookie']).split(';')[0]!;

  it('keeps everything but health, meta and sign-in behind a session', async () => {
    const app = await basicApp();
    expect((await app.inject('/healthz')).statusCode).toBe(200);
    expect((await app.inject('/api/meta')).statusCode).toBe(200);
    expect((await app.inject('/api/auth/session')).json()).toEqual({ mode: 'basic' });
    const res = await app.inject('/api/connections');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthenticated', message: 'Sign in to continue.' });
    expect((await app.inject('/api/unknown')).statusCode).toBe(401);
  });

  it('is not fooled by other spellings of a protected URL', async () => {
    const app = await basicApp();
    for (const url of [
      '/api/connections/',
      '/api//connections',
      '/%61pi/connections',
      '/api/%63onnections',
      '/API/connections',
      '/api/connections?x=/api/meta',
    ]) {
      const res = await app.inject(url);
      expect(res.statusCode, url).not.toBe(200);
    }
  });

  it('signs in with an HttpOnly, SameSite cookie and answers with the user', async () => {
    const app = await basicApp();
    const res = await login(app);
    expect(res.statusCode).toBe(200);
    const body = res.json<SessionInfo>();
    expect(body).toMatchObject({ mode: 'basic', user: { name: 'alice' } });
    expect(body.csrfToken).toMatch(/^[\w-]{40,}$/);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/^rabbit_ui_session=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax/);
    expect(cookie).not.toContain('Secure');

    const session = await app.inject({
      url: '/api/auth/session',
      headers: { cookie: cookieOf(res) },
    });
    expect(session.json()).toEqual(body);
    const list = await app.inject({ url: '/api/connections', headers: { cookie: cookieOf(res) } });
    expect(list.statusCode).toBe(200);
  });

  it('marks the cookie Secure over HTTPS, behind a trusted proxy or when told to', async () => {
    const direct = await login(await basicApp(), 'correct horse', { 'x-forwarded-proto': 'https' });
    expect(String(direct.headers['set-cookie'])).not.toContain('Secure'); // proxy not trusted
    const proxied = await login(await basicApp('', { RABBIT_UI_TRUST_PROXY: 'true' }), undefined, {
      'x-forwarded-proto': 'https',
    });
    expect(String(proxied.headers['set-cookie'])).toContain('; Secure');
    const always = await login(await basicApp('  session: { secureCookie: always }'));
    expect(String(always.headers['set-cookie'])).toContain('; Secure');
  });

  it('refuses a wrong password without telling whether the user exists', async () => {
    const app = await basicApp();
    const wrong = await login(app, 'wrong');
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'mallory', password: 'correct horse' },
    });
    for (const res of [wrong, unknown]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({
        error: 'unauthenticated',
        message: 'Wrong username or password.',
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('blocks a client after ten failed sign-ins, even with the right password', async () => {
    const app = await basicApp();
    for (let index = 0; index < 10; index++) {
      expect((await login(app, `guess ${index}`)).statusCode).toBe(401);
    }
    const blocked = await login(app);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('requires the CSRF token for anything but reads', async () => {
    const app = await basicApp();
    const res = await login(app);
    const cookie = cookieOf(res);
    const { csrfToken } = res.json<SessionInfo>();
    const post = (headers: Record<string, string>) =>
      app.inject({ method: 'POST', url: '/api/connections', payload: { name: '' }, headers });

    const missing = await post({ cookie });
    expect(missing.statusCode).toBe(403);
    expect(missing.json()).toMatchObject({ error: 'csrf' });
    expect((await post({ cookie, 'x-csrf-token': 'guess' })).statusCode).toBe(403);
    // with the token the request reaches the route, which validates the body
    expect((await post({ cookie, 'x-csrf-token': csrfToken! })).statusCode).toBe(400);
  });

  it('signs out for real: the old cookie stops working', async () => {
    const app = await basicApp();
    const res = await login(app);
    const cookie = cookieOf(res);
    const { csrfToken } = res.json<SessionInfo>();
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie, 'x-csrf-token': csrfToken! },
    });
    expect(out.statusCode).toBe(200);
    expect(out.json()).toEqual({ mode: 'basic' });
    expect(String(out.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await app.inject({ url: '/api/connections', headers: { cookie } })).statusCode).toBe(
      401,
    );
  });

  it('issues a new session id on every sign-in', async () => {
    const app = await basicApp();
    const first = cookieOf(await login(app));
    const second = await login(app, undefined, { cookie: first });
    expect(cookieOf(second)).not.toBe(first);
    expect(
      (await app.inject({ url: '/api/connections', headers: { cookie: first } })).statusCode,
    ).toBe(401);
  });

  it('leaves the API open in mode none', async () => {
    const app = await buildApp({
      config: loadConfig({ env: { RABBIT_UI_STATIC_DIR: '/nonexistent' } }),
      logger: false,
    });
    expect((await app.inject('/api/auth/session')).json()).toEqual({ mode: 'none', role: 'admin' });
    expect((await app.inject('/api/connections')).statusCode).toBe(200);
  });
});
