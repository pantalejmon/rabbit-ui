/**
 * Reads the fixture Prometheus server (`pnpm broker:up`, port 9090, rabbit-ui/rabbit-ui), which
 * scrapes rabbit-a's detailed endpoint and rabbit-b's per-object endpoint
 * (dev/prometheus/prometheus.yml). Override with RABBIT_UI_IT_PROMQL_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '../src/management/management.client.js';
import { versionAtLeast } from '../src/management/version.util.js';
import { PromqlClient } from '../src/metrics/promql.client.js';
import { promqlQueries, statsFromPromql } from '../src/metrics/promql-stats.logic.js';
import { queueId } from '../src/topology/model.logic.js';
import type { PromqlStats } from '../src/metrics/promql-stats.dto.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const promqlUrl = process.env.RABBIT_UI_IT_PROMQL_URL ?? 'http://localhost:9090';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
const prometheus = new PromqlClient({
  url: promqlUrl,
  auth: { type: 'basic', username: 'rabbit-ui', password: 'rabbit-ui' },
});
const VHOST = '/';
const QUEUE = 'it.promql';
const PUBLISHED = 2;
/** The broker updates its metrics every 5 s, and Prometheus scrapes them every 5 s. */
const SCRAPE_WAIT_MS = 40_000;
const POLL_MS = 1000;

async function read(selector: string, vhost: string): Promise<PromqlStats> {
  const queries = promqlQueries(selector, vhost);
  const [counts, rates, versions] = await Promise.all([
    prometheus.query(queries.counts),
    prometheus.query(queries.rates),
    prometheus.query(queries.versions),
  ]);
  return statsFromPromql({ counts, rates, versions }, vhost);
}

async function readUntil(
  selector: string,
  vhost: string,
  done: (reading: PromqlStats) => boolean,
): Promise<PromqlStats> {
  const deadline = Date.now() + SCRAPE_WAIT_MS;
  for (;;) {
    const reading = await read(selector, vhost);
    if (done(reading) || Date.now() > deadline) {
      return reading;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function publish(count: number) {
  for (let index = 0; index < count; index++) {
    await admin.publish(VHOST, '', {
      properties: {},
      routing_key: QUEUE,
      payload: `m${index}`,
      payload_encoding: 'string',
    });
  }
}

beforeAll(async () => {
  await admin.createQueue(VHOST, QUEUE, { durable: true });
  await admin.purgeQueue(VHOST, QUEUE);
});
afterAll(() => admin.deleteQueue(VHOST, QUEUE));

describe('Prometheus server', () => {
  it(
    'has the message count of a queue under the detailed names',
    async () => {
      await publish(PUBLISHED);
      const id = queueId(VHOST, QUEUE);
      const result = await readUntil(
        'rabbitmq_cluster="rabbit-a"',
        VHOST,
        (reading) => reading.stats.get(id)?.messages === PUBLISHED,
      );
      expect(result.stats.get(id)).toMatchObject({
        messages: PUBLISHED,
        ready: PUBLISHED,
        consumers: 0,
      });
    },
    SCRAPE_WAIT_MS + 5000,
  );

  it(
    'has rates from rate() right away on RabbitMQ 4.0 or later',
    async (ctx) => {
      const { rabbitmq_version: version } = await admin.overview();
      const id = queueId(VHOST, QUEUE);
      // rate() sees increases between scrapes only: the first test's messages made the series
      await publish(PUBLISHED);
      const result = await readUntil(
        'rabbitmq_cluster="rabbit-a"',
        VHOST,
        (reading) => !reading.traffic || (reading.stats.get(id)?.publishIn ?? 0) > 0,
      );
      expect(result.traffic).toBe(versionAtLeast(version, '4.0.0'));
      if (!result.traffic) {
        ctx.skip();
      }
      expect(result.stats.get(id)?.publishIn).toBeGreaterThan(0);
    },
    SCRAPE_WAIT_MS + 5000,
  );

  it(
    "reads the per-object names of the other cluster's fixture queue",
    async () => {
      const id = queueId('archive', 'archive.all');
      const result = await readUntil('rabbitmq_cluster="rabbit-b"', 'archive', (reading) =>
        reading.stats.has(id),
      );
      expect(result.stats.get(id)).toHaveProperty('messages');
    },
    SCRAPE_WAIT_MS + 5000,
  );

  it('narrows to the selected cluster', async () => {
    const reading = await read('rabbitmq_cluster="rabbit-b"', VHOST);
    expect(reading.stats.has(queueId(VHOST, QUEUE))).toBe(false);
  });

  it('explains a server that wants credentials', async () => {
    const anonymous = new PromqlClient({ url: promqlUrl, auth: { type: 'none' } });
    await expect(anonymous.query('up')).rejects.toThrow(/does it need credentials\? \(401\)/);
  });
});
