import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { ConfigError } from '../src/platform/config/config.error.js';

const TOKEN = 'k3Y-desktop-token-for-tests-0123456789abcdef';

async function desktopApp(): Promise<FastifyInstance> {
  const base = loadConfig({
    env: { RABBIT_UI_MANAGEMENT_URL: 'http://127.0.0.1:1', RABBIT_UI_STATIC_DIR: '/nonexistent' },
  });
  return buildApp({
    config: { ...base, auth: { mode: 'desktop', token: TOKEN, user: 'jan' } },
    logger: false,
  });
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('auth mode desktop', () => {
  it('answers the window that sends the token', async () => {
    const app = await desktopApp();
    const res = await app.inject({ url: '/api/connections', headers: bearer(TOKEN) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([expect.objectContaining({ id: 'default' })]);
  });

  it('refuses every other caller', async () => {
    const app = await desktopApp();
    for (const headers of [
      {},
      bearer(''),
      bearer(`${TOKEN}x`),
      bearer(TOKEN.slice(0, -1)),
      { authorization: TOKEN },
      { authorization: `Basic ${TOKEN}` },
      { cookie: `rabbit_ui_session=${TOKEN}` },
    ]) {
      const res = await app.inject({ url: '/api/connections', headers });
      expect(res.statusCode, JSON.stringify(headers)).toBe(401);
    }
    expect((await app.inject({ url: '/API/connections' })).statusCode).not.toBe(200);
  });

  it('needs no CSRF token, since no browser adds the header by itself', async () => {
    const app = await desktopApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: bearer(TOKEN),
    });
    // there is no sign-out to call: the route does not exist, and is not refused for CSRF
    expect(res.statusCode).toBe(404);
  });

  it('describes the session without the token and keeps health and meta public', async () => {
    const app = await desktopApp();
    const session = await app.inject('/api/auth/session');
    expect(session.json()).toEqual({ mode: 'desktop', user: { name: 'jan' }, role: 'admin' });
    expect(session.body).not.toContain(TOKEN);
    expect((await app.inject('/healthz')).statusCode).toBe(200);
    expect((await app.inject('/api/meta')).statusCode).toBe(200);
  });

  it('cannot be chosen in a config file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-desktop-')), 'c.yaml');
    writeFileSync(file, 'auth:\n  mode: desktop\n  token: guessable\n  user: x\n');
    expect(() => loadConfig({ configPath: file, env: {} })).toThrow(ConfigError);
  });
});
