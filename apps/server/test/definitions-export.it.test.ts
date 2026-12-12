/**
 * The definitions export against the fixture broker (`pnpm broker:up`): exported through
 * rabbit-ui, a vhost imports again into an empty one. RabbitMQ 4.2+ leaves internal exchanges
 * out of its own export while keeping their bindings, which would make that import fail.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const FIXTURE_VHOST = 'shop';
const VHOST = 'it-export';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
let app: FastifyInstance;

/** Objects the other integration tests declare in `shop` for a moment. */
const isTestObject = (name: string) => /^it[.-]/.test(name);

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
  await admin.request('PUT', `/vhosts/${VHOST}`, { body: {} });
});
afterAll(async () => {
  await admin.request('DELETE', `/vhosts/${VHOST}`).catch(() => undefined);
  await app.close();
});

describe('definitions export', () => {
  it('keeps internal exchanges, so the export of a vhost imports into an empty one', async () => {
    const res = await app.inject(`/api/connections/default/definitions?vhost=${FIXTURE_VHOST}`);
    expect(res.statusCode).toBe(200);
    const exported = res.json<Definitions>();
    expect(exported.exchanges?.find((exchange) => exchange.name === 'audit')).toMatchObject({
      internal: true,
    });

    // the fixture's topology only: no shovels (they would consume from `shop`), no other tests'
    const topology: Definitions = {
      exchanges: exported.exchanges?.filter((exchange) => !isTestObject(exchange.name)),
      queues: exported.queues?.filter((queue) => !isTestObject(queue.name)),
      bindings: exported.bindings?.filter(
        (binding) => !isTestObject(binding.source) && !isTestObject(binding.destination),
      ),
      policies: exported.policies,
    };
    const imported = await app.inject({
      method: 'POST',
      url: '/api/connections/default/definitions/import',
      payload: { definitions: topology, vhost: VHOST },
    });
    expect(imported.statusCode, imported.body).toBe(200);
    const audit = (await admin.exchanges(VHOST)).find((exchange) => exchange.name === 'audit');
    expect(audit?.internal).toBe(true);
    expect((await admin.bindings(VHOST)).some((binding) => binding.source === 'audit')).toBe(true);

    const preview = await app.inject({
      method: 'POST',
      url: '/api/connections/default/definitions/preview',
      payload: { definitions: topology, vhost: VHOST },
    });
    const items = preview.json<{ items: Array<{ status: string; label: string }> }>().items;
    expect(items.filter((item) => item.status !== 'same')).toEqual([]);
  });
});
