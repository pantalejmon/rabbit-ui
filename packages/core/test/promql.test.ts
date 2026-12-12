import { describe, expect, it } from 'vitest';
import { PrometheusError } from '../src/metrics/prometheus.error.js';
import { PromqlClient } from '../src/metrics/promql.client.js';
import {
  isLabelSelector,
  promqlQueries,
  statsFromPromql,
} from '../src/metrics/promql-stats.logic.js';
import { exchangeId, queueId } from '../src/topology/model.logic.js';
import type { Sample } from '../src/metrics/prometheus-text.dto.js';

const sample = (name: string, labels: Record<string, string>, value: number): Sample => ({
  name,
  labels,
  value,
});
const rate = (tag: string, labels: Record<string, string>, value: number) =>
  sample('', { ...labels, rabbit_ui_rate: tag }, value);
const V4 = [sample('', { rabbitmq_version: '4.1.2' }, 3)];

describe('isLabelSelector', () => {
  it('accepts label matchers with every operator, and nothing', () => {
    expect(isLabelSelector('')).toBe(true);
    expect(isLabelSelector('job="rabbitmq"')).toBe(true);
    expect(isLabelSelector(' job = "a" , cluster!="b", env=~"prod.*",x!~"y\\"z" ,')).toBe(true);
  });

  it('refuses anything that would leave the braces', () => {
    expect(isLabelSelector('{job="rabbitmq"}')).toBe(false);
    expect(isLabelSelector('job="a"}) or vector(1')).toBe(false);
    expect(isLabelSelector('job=a')).toBe(false);
    expect(isLabelSelector('job="a" cluster="b"')).toBe(false);
    expect(isLabelSelector('1job="a"')).toBe(false);
  });
});

describe('promqlQueries', () => {
  it('narrows every query to the vhost and the selector', () => {
    const queries = promqlQueries('cluster="prod"', 'shop');
    expect(queries.counts).toContain('vhost="shop", cluster="prod"');
    expect(queries.rates).toContain('vhost="shop", cluster="prod"');
    expect(queries.versions).toBe(
      'count by (rabbitmq_version) ({__name__=~"rabbitmq_build_info", cluster="prod"})',
    );
  });

  it('keeps a vhost name with quotes and backslashes inside its string', () => {
    const queries = promqlQueries('', 'a"b\\c');
    expect(queries.counts).toContain('vhost="a\\"b\\\\c"');
    expect(queries.counts).not.toContain(', }');
  });

  it('takes rates over a minute, one term per counter', () => {
    const queries = promqlQueries('', '/');
    expect(queries.rates).toContain('[1m]');
    expect(queries.rates).toContain('"rabbitmq_detailed_:deliver:queue_get_total"');
    expect(queries.rates).toContain('"rabbitmq_:routed:queue_exchange_messages_published_total"');
  });
});

describe('statsFromPromql', () => {
  const QUEUE_ID = queueId('shop', 'orders');
  const EXCHANGE_ID = exchangeId('shop', 'orders');

  it('reads counts and rates per object, adding the counters of one rate', () => {
    const { stats, traffic } = statsFromPromql(
      {
        counts: [
          sample('rabbitmq_detailed_queue_messages', { queue: 'orders' }, 4),
          sample('rabbitmq_detailed_queue_consumers', { queue: 'orders' }, 2),
        ],
        rates: [
          rate(
            'rabbitmq_detailed_:deliver:queue_messages_delivered_ack_total',
            { queue: 'orders' },
            2,
          ),
          rate('rabbitmq_detailed_:deliver:queue_get_total', { queue: 'orders' }, 0.5),
          rate('rabbitmq_detailed_:ack:queue_messages_acked_total', { queue: 'orders' }, 2),
          rate(
            'rabbitmq_detailed_:exchangeIn:exchange_messages_published_total',
            { exchange: 'orders' },
            3,
          ),
          rate(
            'rabbitmq_detailed_:routed:queue_exchange_messages_published_total',
            { exchange: 'orders', queue: 'orders' },
            3,
          ),
        ],
        versions: V4,
      },
      'shop',
    );
    expect(traffic).toBe(true);
    expect(stats.get(QUEUE_ID)).toEqual({
      messages: 4,
      consumers: 2,
      deliver: 2.5,
      ack: 2,
      publishIn: 3,
    });
    expect(stats.get(EXCHANGE_ID)).toEqual({ publishIn: 3, publishOut: 3 });
  });

  it('takes a series without an exchange label for the default exchange', () => {
    const { stats } = statsFromPromql(
      {
        counts: [],
        rates: [
          rate('rabbitmq_:routed:queue_exchange_messages_published_total', { queue: 'orders' }, 1),
        ],
        versions: V4,
      },
      'shop',
    );
    expect(stats.get(exchangeId('shop', ''))).toEqual({ publishOut: 1 });
    expect(stats.get(QUEUE_ID)).toEqual({ publishIn: 1 });
  });

  it('prefers the detailed names when the server has both, instead of counting twice', () => {
    const { stats } = statsFromPromql(
      {
        counts: [
          sample('rabbitmq_queue_messages', { queue: 'orders' }, 9),
          sample('rabbitmq_detailed_queue_messages', { queue: 'orders' }, 4),
        ],
        rates: [
          rate('rabbitmq_:ack:queue_messages_acked_total', { queue: 'orders' }, 7),
          rate('rabbitmq_detailed_:ack:queue_messages_acked_total', { queue: 'orders' }, 2),
        ],
        versions: V4,
      },
      'shop',
    );
    expect(stats.get(QUEUE_ID)).toEqual({ messages: 4, ack: 2 });
  });

  it('reads the per-object names when only those were scraped', () => {
    const { stats } = statsFromPromql(
      {
        counts: [sample('rabbitmq_queue_messages', { queue: 'orders' }, 9)],
        rates: [],
        versions: V4,
      },
      'shop',
    );
    expect(stats.get(QUEUE_ID)).toEqual({ messages: 9 });
  });

  it('gives counts only unless every node runs 4.0 or later', () => {
    const answers = {
      counts: [sample('rabbitmq_detailed_queue_messages', { queue: 'orders' }, 4)],
      rates: [rate('rabbitmq_detailed_:ack:queue_messages_acked_total', { queue: 'orders' }, 2)],
    };
    for (const versions of [
      [],
      [sample('', { rabbitmq_version: '3.13.7' }, 1), ...V4],
      [sample('', {}, 1)],
    ]) {
      const reading = statsFromPromql({ ...answers, versions }, 'shop');
      expect(reading.traffic).toBe(false);
      expect(reading.stats.get(QUEUE_ID)).toEqual({ messages: 4 });
    }
  });

  it('skips values that are not numbers', () => {
    const { stats } = statsFromPromql(
      {
        counts: [sample('rabbitmq_detailed_queue_consumer_utilisation', { queue: 'orders' }, NaN)],
        rates: [],
        versions: V4,
      },
      'shop',
    );
    expect(stats.size).toBe(0);
  });
});

describe('PromqlClient', () => {
  const answering = (status: number, body: unknown) => {
    const requests: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetch = (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      const text = typeof body === 'string' ? body : JSON.stringify(body);
      return Promise.resolve(new Response(text, { status }));
    };
    return { requests, fetch };
  };
  const vector = (result: unknown[]) => ({
    status: 'success',
    data: { resultType: 'vector', result },
  });

  it('posts the query with the credentials and returns the series', async () => {
    const stub = answering(
      200,
      vector([{ metric: { __name__: 'up', job: 'rabbitmq' }, value: [1, '1'] }]),
    );
    const client = new PromqlClient({
      url: 'https://prom.example/prefix/',
      auth: { type: 'bearer', token: 't0k' },
      fetch: stub.fetch,
    });
    await expect(client.query('up')).resolves.toEqual([
      { name: 'up', labels: { job: 'rabbitmq' }, value: 1 },
    ]);
    const { url, init } = stub.requests[0]!;
    expect(url).toBe('https://prom.example/prefix/api/v1/query');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('query=up');
    expect((init?.headers as Record<string, string>).authorization).toBe('Bearer t0k');
  });

  it('says whether credentials are missing or refused', async () => {
    const none = new PromqlClient({
      url: 'http://prom:9090',
      auth: { type: 'none' },
      fetch: answering(401, 'Unauthorized').fetch,
    });
    await expect(none.query('up')).rejects.toThrow(/does it need credentials\? \(401\)/);
    const wrong = new PromqlClient({
      url: 'http://prom:9090',
      auth: { type: 'basic', username: 'u', password: 'p' },
      fetch: answering(403, 'Forbidden').fetch,
    });
    await expect(wrong.query('up')).rejects.toThrow(/refused the credentials \(403\)/);
  });

  it("passes on Prometheus' reason for a query it cannot run", async () => {
    const client = new PromqlClient({
      url: 'http://prom:9090',
      auth: { type: 'none' },
      fetch: answering(422, { status: 'error', error: 'many-to-many matching not allowed' }).fetch,
    });
    await expect(client.query('x')).rejects.toThrow(
      'http://prom:9090 could not run the query: many-to-many matching not allowed',
    );
  });

  it('refuses an answer that is not a Prometheus vector', async () => {
    for (const [status, body] of [
      [405, '<html>Method Not Allowed</html>'],
      [200, { status: 'success', data: { resultType: 'matrix', result: [] } }],
      [200, vector([{ metric: null, value: [1, '1'] }])],
    ] as const) {
      const client = new PromqlClient({
        url: 'http://rabbit:15672',
        auth: { type: 'none' },
        fetch: answering(status, body).fetch,
      });
      const error = await client.query('up').catch((error: unknown) => error);
      expect(error).toBeInstanceOf(PrometheusError);
      expect((error as Error).message).toMatch(/is it a Prometheus server\?/);
    }
  });
});
