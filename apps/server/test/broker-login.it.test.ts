/**
 * `auth.mode: rabbitmq` against the fixture broker from dev/docker-compose.yml (`pnpm broker:up`):
 * the broker checks passwords, and each session acts with its own broker permissions.
 * Override the broker with RABBIT_UI_IT_URL.
 */
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
/** Exists only for this test: a valid broker user without any management tag. */
const NO_TAG_USER = 'rabbit-ui-it-no-tag';
const QUEUE = 'rabbit-ui-it-broker-login';

let app: FastifyInstance;

beforeAll(async () => {
  await admin.request('PUT', `/users/${NO_TAG_USER}`, { body: { password: 'secret', tags: '' } });
  const config = loadConfig({
    env: {
      RABBIT_UI_AUTH_MODE: 'rabbitmq',
      RABBIT_UI_MANAGEMENT_URL: managementUrl,
      RABBIT_UI_STATIC_DIR: '/none',
    },
  });
  app = await buildApp({ config, logger: false });
});

afterAll(async () => {
  await app.close();
  await admin.request('DELETE', `/users/${NO_TAG_USER}`);
  await admin.deleteQueue('shop', QUEUE).catch(() => undefined); // a failed run may not create it
});

async function signIn(username: string, password: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password },
  });
  return { res, headers: sessionHeaders(res) };
}

function sessionHeaders(res: LightMyRequestResponse) {
  return {
    cookie: String(res.headers['set-cookie']).split(';')[0]!,
    'x-csrf-token': String((res.json() as { csrfToken?: string }).csrfToken),
  };
}

const createQueue = (headers: Record<string, string>) =>
  app.inject({
    method: 'PUT',
    url: `/api/connections/default/queues/shop/${QUEUE}`,
    headers,
    payload: {},
  });

describe('signing in with RabbitMQ credentials', () => {
  it('refuses a wrong password', async () => {
    const { res } = await signIn('viewer', 'wrong');
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Wrong username or password.');
  });

  it('explains a user without a management tag', async () => {
    const { res } = await signIn(NO_TAG_USER, 'secret');
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toMatch(/management, monitoring or administrator tag/);
  });

  it("gives each session its broker user's permissions", async () => {
    const viewer = await signIn('viewer', 'viewer');
    expect(viewer.res.json()).toMatchObject({ mode: 'rabbitmq', user: { name: 'viewer' } });
    const overview = await app.inject({
      url: '/api/connections/default/overview',
      headers: viewer.headers,
    });
    expect(overview.statusCode).toBe(200);
    const refused = await createQueue(viewer.headers);
    expect(refused.statusCode).toBeGreaterThanOrEqual(400);
    expect(refused.json().error).toBe('forbidden');

    const adminSession = await signIn('admin', 'admin');
    expect((await createQueue(adminSession.headers)).statusCode).toBe(201);
  });
});
