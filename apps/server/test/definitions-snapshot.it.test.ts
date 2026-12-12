/**
 * The topology snapshot against the fixture broker (`pnpm broker:up`): read from the list
 * endpoints, it must compare equal to the broker's own definitions export of the same vhost –
 * otherwise comparing a live vhost with a file would show differences that are not there.
 *
 * It runs in a vhost of its own, a copy of the fixture's `shop`: other integration tests declare
 * and delete objects in `shop` while they run, so a snapshot and an export read there a moment
 * apart can differ for real.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compareTopology } from '@rabbit-ui/core/definitions/compare.logic';
import type { TopologySnapshot } from '@rabbit-ui/core/definitions/compare.dto';
import { withVhost } from '@rabbit-ui/core/definitions/diff.logic';
import { ManagementClient } from '@rabbit-ui/core/management/management.client';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const FIXTURE_VHOST = 'shop';
const VHOST = 'it-snapshot';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
let app: FastifyInstance;

/** Objects the other integration tests declare in `shop` for a moment. */
const isTestObject = (name: string) => /^it[.-]/.test(name);

/**
 * The fixture's topology without its shovels, which would consume from `shop`, and without the
 * other tests' objects, plus a shovel that stays inside the copy – its URI carries the password
 * the snapshot must mask.
 */
async function copyFixture() {
  const fixture = await admin.definitions(FIXTURE_VHOST);
  const exported = new Set((fixture.exchanges ?? []).map((exchange) => exchange.name));
  // RabbitMQ 4.2+ leaves internal exchanges out of an export, but not their bindings
  const internal = (await admin.exchanges(FIXTURE_VHOST)).filter(
    (exchange) =>
      exchange.internal && !exchange.name.startsWith('amq.') && !exported.has(exchange.name),
  );
  const uri = `amqp://admin:admin@localhost/${VHOST}`;
  await admin.request('PUT', `/vhosts/${VHOST}`, { body: {} });
  await admin.importDefinitions(
    {
      ...fixture,
      exchanges: [
        ...(fixture.exchanges ?? []).filter((exchange) => !isTestObject(exchange.name)),
        ...internal.map(({ name, type, durable, auto_delete, arguments: args }) => ({
          name,
          type,
          durable,
          auto_delete,
          internal: true,
          arguments: args,
        })),
      ] as never,
      bindings: (fixture.bindings ?? []).filter(
        (binding) => !isTestObject(binding.source) && !isTestObject(binding.destination),
      ),
      queues: [
        ...(fixture.queues ?? []).filter((queue) => !isTestObject(queue.name)),
        { name: 'it.snap.src', durable: true, auto_delete: false, arguments: {} },
        { name: 'it.snap.dest', durable: true, auto_delete: false, arguments: {} },
      ] as never,
      parameters: [
        {
          component: 'shovel',
          name: 'it-snap',
          value: {
            'src-uri': uri,
            'src-queue': 'it.snap.src',
            'dest-uri': uri,
            'dest-queue': 'it.snap.dest',
          },
        },
      ] as never,
    },
    VHOST,
  );
}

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
  await copyFixture();
});
afterAll(async () => {
  await admin.request('DELETE', `/vhosts/${VHOST}`).catch(() => undefined);
  await app.close();
});

describe('topology snapshot', () => {
  it('matches the definitions export of the same vhost, in both directions', async () => {
    const res = await app.inject(`/api/connections/default/definitions/snapshot?vhost=${VHOST}`);
    expect(res.statusCode).toBe(200);
    const snapshot = res.json<TopologySnapshot>();
    expect(snapshot.notes).toEqual([]);
    expect(res.body).not.toContain('admin:admin');
    expect(JSON.stringify(snapshot.definitions.parameters)).toContain(
      `amqp://admin:***@localhost/${VHOST}`,
    );

    const exported = withVhost(await admin.definitions(VHOST), VHOST);
    const scope = { sourceVhost: VHOST, targetVhost: VHOST };
    // the only difference allowed: internal exchanges RabbitMQ 4.2+ leaves out of the export
    const inExport = new Set((exported.exchanges ?? []).map((exchange) => exchange.name));
    const omitted = (snapshot.definitions.exchanges ?? [])
      .filter(
        (exchange) =>
          exchange.internal && !exchange.name.startsWith('amq.') && !inExport.has(exchange.name),
      )
      .map((exchange) => ['exchange', exchange.name]);
    for (const items of [
      compareTopology(exported, snapshot.definitions, scope),
      compareTopology(snapshot.definitions, exported, scope),
    ]) {
      expect(items.length).toBeGreaterThan(0);
      expect(
        items
          .filter((item) => item.status !== 'same')
          .map((item) => [item.kind, (item.source ?? item.target)?.name]),
      ).toEqual(omitted);
    }
  });
});
