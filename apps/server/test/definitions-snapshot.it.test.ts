/**
 * The topology snapshot against the fixture broker (`pnpm broker:up`): read from the list
 * endpoints, it must compare equal to the broker's own definitions export of the same vhost –
 * otherwise comparing a live vhost with a file would show differences that are not there.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compareTopology, type TopologySnapshot } from '@rabbit-ui/core/definitions/compare';
import { withVhost } from '@rabbit-ui/core/definitions/diff';
import { ManagementClient } from '@rabbit-ui/core/management/client';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const VHOST = 'shop';
let app: FastifyInstance;

beforeAll(async () => {
  const config = loadConfig({
    env: {
      RABBIT_UI_MANAGEMENT_URL: managementUrl,
      RABBIT_UI_USERNAME: 'admin',
      RABBIT_UI_PASSWORD: 'admin',
      RABBIT_UI_STATIC_DIR: '/none',
    },
  });
  app = await buildApp({ config, logger: false });
});
afterAll(() => app.close());

describe('topology snapshot', () => {
  it('matches the definitions export of the same vhost, in both directions', async () => {
    const res = await app.inject(`/api/connections/default/definitions/snapshot?vhost=${VHOST}`);
    expect(res.statusCode).toBe(200);
    const snapshot = res.json<TopologySnapshot>();
    expect(snapshot.notes).toEqual([]);
    expect(res.body).not.toContain('admin:admin');

    const admin = new ManagementClient({
      url: managementUrl,
      auth: { type: 'basic', username: 'admin', password: 'admin' },
    });
    const exported = withVhost(await admin.definitions(VHOST), VHOST);
    const scope = { sourceVhost: VHOST, targetVhost: VHOST };
    for (const items of [
      compareTopology(exported, snapshot.definitions, scope),
      compareTopology(snapshot.definitions, exported, scope),
    ]) {
      expect(items.length).toBeGreaterThan(0);
      expect(items.filter((i) => i.status !== 'same')).toEqual([]);
    }
  });
});
