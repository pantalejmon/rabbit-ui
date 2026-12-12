/**
 * Reads `rabbitmq_prometheus` of the fixture broker rabbit-a (`pnpm broker:up`, port 15692).
 * Override with RABBIT_UI_IT_PROMETHEUS_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '../src/management/management.client.js';
import { versionAtLeast } from '../src/management/version.util.js';
import {
  isBrokerMetric,
  reportsTraffic,
  snapshotFromSamples,
  statsFromSnapshots,
} from '../src/metrics/broker-metrics.logic.js';
import { PrometheusClient } from '../src/metrics/prometheus.client.js';
import { parsePrometheusText } from '../src/metrics/prometheus-text.util.js';
import { queueId } from '../src/topology/model.logic.js';
import type { MetricsSnapshot } from '../src/metrics/broker-metrics.dto.js';

const managementUrl = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const prometheusUrl = process.env.RABBIT_UI_IT_PROMETHEUS_URL ?? 'http://localhost:15692';
const admin = new ManagementClient({
  url: managementUrl,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
const prometheus = new PrometheusClient({ url: prometheusUrl });
const VHOST = '/';
const QUEUE = 'it.prometheus';
const ID = queueId(VHOST, QUEUE);
const PUBLISHED = 3;
/** The broker updates its metrics once per statistics interval, 5 s by default. */
const METRICS_WAIT_MS = 20_000;
const POLL_MS = 500;

async function read(): Promise<MetricsSnapshot> {
  const text = await prometheus.detailed(VHOST);
  return snapshotFromSamples(parsePrometheusText(text, isBrokerMetric), VHOST, Date.now());
}

async function readUntil(
  done: (metricsSnapshot: MetricsSnapshot) => boolean,
): Promise<MetricsSnapshot> {
  const deadline = Date.now() + METRICS_WAIT_MS;
  for (;;) {
    const metricsSnapshot = await read();
    if (done(metricsSnapshot) || Date.now() > deadline) {
      return metricsSnapshot;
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
  // durable: newer 4.x refuses transient non-exclusive queues (transient_nonexcl_queues)
  await admin.createQueue(VHOST, QUEUE, { durable: true });
  await admin.purgeQueue(VHOST, QUEUE);
});
afterAll(() => admin.deleteQueue(VHOST, QUEUE));

describe('rabbitmq_prometheus', () => {
  it(
    'reports the message count of a queue',
    async () => {
      await publish(PUBLISHED);
      const snapshot = await readUntil(
        (metricsSnapshot) => metricsSnapshot.queues.get(ID)?.messages === PUBLISHED,
      );
      expect(snapshot.queues.get(ID)).toMatchObject({
        messages: PUBLISHED,
        ready: PUBLISHED,
        consumers: 0,
      });
    },
    METRICS_WAIT_MS + 5000,
  );

  it('has traffic counters from RabbitMQ 4.0', async () => {
    const { rabbitmq_version: version } = await admin.overview();
    const samples = parsePrometheusText(await prometheus.detailed(VHOST), isBrokerMetric);
    expect(reportsTraffic(samples)).toBe(versionAtLeast(version, '4.0.0'));
  });

  it(
    'gives a publish rate from two readings on RabbitMQ 4.0 or later',
    async (ctx) => {
      const { rabbitmq_version: version } = await admin.overview();
      if (!versionAtLeast(version, '4.0.0')) {
        ctx.skip();
      }
      const before = await read();
      const publishedBefore = before.queues.get(ID)?.published ?? 0;
      await publish(PUBLISHED);
      const after = await readUntil(
        (metricsSnapshot) => (metricsSnapshot.queues.get(ID)?.published ?? 0) > publishedBefore,
      );
      expect(statsFromSnapshots(before, after).get(ID)?.publishIn).toBeGreaterThan(0);
    },
    METRICS_WAIT_MS + 5000,
  );

  it('explains a URL that is not a metrics listener', async () => {
    const wrong = new PrometheusClient({ url: managementUrl });
    await expect(wrong.detailed(VHOST)).rejects.toThrow(/usually port 15692/);
  });
});
