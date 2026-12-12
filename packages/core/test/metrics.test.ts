import { describe, expect, it } from 'vitest';
import {
  isBrokerMetric,
  reportsTraffic,
  snapshotFromSamples,
  statsFromSnapshots,
  withMetrics,
} from '../src/metrics/broker-metrics.logic.js';
import { PrometheusClient } from '../src/metrics/prometheus.client.js';
import { PrometheusError } from '../src/metrics/prometheus.error.js';
import { parsePrometheusText } from '../src/metrics/prometheus-text.util.js';
import { exchangeId, queueId } from '../src/topology/model.logic.js';
import type { MetricsSnapshot } from '../src/metrics/broker-metrics.dto.js';
import type { TopologyNode } from '../src/topology/model.dto.js';

const SCRAPE = `# TYPE rabbitmq_detailed_queue_messages_ready gauge
rabbitmq_detailed_queue_messages_ready{vhost="shop",queue="orders"} 3
rabbitmq_detailed_queue_messages_unacked{vhost="shop",queue="orders"} 1
rabbitmq_detailed_queue_messages{vhost="shop",queue="orders"} 4
rabbitmq_detailed_queue_consumers{vhost="shop",queue="orders"} 2
rabbitmq_detailed_queue_messages_delivered_ack_total{vhost="shop",queue="orders"} 100
rabbitmq_detailed_queue_get_total{vhost="shop",queue="orders"} 5
rabbitmq_detailed_queue_messages_acked_total{vhost="shop",queue="orders"} 90
rabbitmq_detailed_queue_exchange_messages_published_total{vhost="shop",exchange="in",queue="orders"} 200
rabbitmq_detailed_queue_exchange_messages_published_total{vhost="shop",exchange="",queue="orders"} 10
rabbitmq_detailed_exchange_messages_published_total{vhost="shop",exchange="in"} 250
rabbitmq_detailed_queue_messages_ready{vhost="other",queue="orders"} 99
`;

const ORDERS = queueId('shop', 'orders');
const IN = exchangeId('shop', 'in');

function snapshot(text: string, at: number): MetricsSnapshot {
  return snapshotFromSamples(parsePrometheusText(text, isBrokerMetric), 'shop', at);
}

/** The scrape with every counter grown by `by`. */
function grown(by: number): string {
  return SCRAPE.replace(
    /_total\{([^}]*)\} (\d+)/g,
    (_m, labels: string, count: string) => `_total{${labels}} ${Number(count) + by}`,
  );
}

describe('parsePrometheusText', () => {
  it('reads names, labels and values, and skips comments and blank lines', () => {
    expect(
      parsePrometheusText('# HELP x\n\nup 1\nrequests_total{code="200",path="/"} 7 1700000000\n'),
    ).toEqual([
      { name: 'up', labels: {}, value: 1 },
      { name: 'requests_total', labels: { code: '200', path: '/' }, value: 7 },
    ]);
  });

  it('unescapes label values: quotes, backslashes, new lines, commas and braces', () => {
    const [sample] = parsePrometheusText('m{queue="a \\"b\\" c\\\\d\\ne,f}",vhost="/",} 1');
    expect(sample?.labels).toEqual({ queue: 'a "b" c\\d\ne,f}', vhost: '/' });
  });

  it('reads infinities and skips values that are not numbers', () => {
    expect(
      parsePrometheusText('a +Inf\nb -Inf\nc NaN\nd abc').map((sample) => sample.value),
    ).toEqual([Infinity, -Infinity]);
  });

  it('skips malformed lines instead of failing the scrape', () => {
    expect(parsePrometheusText('m{queue="unterminated} 1\nm{queue} 2\n{x="1"} 3\nok 4')).toEqual([
      { name: 'ok', labels: {}, value: 4 },
    ]);
  });

  it('keeps the last value of a repeated label, as RabbitMQ 4.0.0 repeats vhost', () => {
    const [sample] = parsePrometheusText('m{vhost="/",queue="q",vhost="/"} 1');
    expect(sample?.labels).toEqual({ vhost: '/', queue: 'q' });
  });

  it('parses only the wanted metrics', () => {
    expect(parsePrometheusText(SCRAPE, isBrokerMetric)).toHaveLength(11);
    expect(
      parsePrometheusText('erlang_vm_memory 5\nrabbitmq_detailed_other 1', isBrokerMetric),
    ).toEqual([]);
  });
});

describe('reportsTraffic', () => {
  const buildInfo = (version: string) =>
    parsePrometheusText(
      `rabbitmq_build_info{rabbitmq_version="${version}",prometheus_plugin_version="${version}"} 1`,
      isBrokerMetric,
    );

  it('is true from RabbitMQ 4.0, whose endpoint has publish and delivery counters', () => {
    expect(reportsTraffic(buildInfo('4.0.0'))).toBe(true);
    expect(reportsTraffic(buildInfo('4.2.1'))).toBe(true);
  });

  it('is false before 4.0 and when the version is missing or unreadable', () => {
    expect(reportsTraffic(buildInfo('3.13.7'))).toBe(false);
    expect(reportsTraffic(buildInfo('main'))).toBe(false);
    expect(reportsTraffic([])).toBe(false);
  });
});

describe('statsFromSnapshots', () => {
  it('gives counts but no rates from a single snapshot', () => {
    const stats = statsFromSnapshots(undefined, snapshot(SCRAPE, 0));
    expect(stats.get(ORDERS)).toEqual({ ready: 3, unacked: 1, messages: 4, consumers: 2 });
    expect(stats.has(IN)).toBe(false);
  });

  it('turns counter increases into rates per second', () => {
    const stats = statsFromSnapshots(snapshot(SCRAPE, 0), snapshot(grown(10), 5_000));
    // two routes into the queue, two delivery counters, one each for acks
    expect(stats.get(ORDERS)).toMatchObject({ publishIn: 4, deliver: 4, ack: 2, redeliver: 0 });
    expect(stats.get(IN)).toEqual({ publishIn: 2, publishOut: 2 });
  });

  it('keeps one vhost only', () => {
    const stats = statsFromSnapshots(undefined, snapshot(SCRAPE, 0));
    expect([...stats.keys()]).toEqual([ORDERS]);
  });

  it('counts everything after a reset as new', () => {
    const before = snapshot(grown(1_000), 0);
    const after = snapshot(SCRAPE, 10_000);
    // acked went from 1 090 down to 90: the queue restarted and acked 90 since
    expect(statsFromSnapshots(before, after).get(ORDERS)?.ack).toBe(9);
  });

  it('takes no increase for an object without an earlier reading', () => {
    const before = snapshot('', 0);
    expect(statsFromSnapshots(before, snapshot(SCRAPE, 1_000)).get(ORDERS)).toMatchObject({
      publishIn: 0,
      deliver: 0,
    });
  });

  it('adds counters reported by several nodes and keeps the larger gauge', () => {
    const twoNodes = parsePrometheusText(
      SCRAPE +
        SCRAPE.replace(
          'messages_ready{vhost="shop",queue="orders"} 3',
          'messages_ready{vhost="shop",queue="orders"} 5',
        ),
      isBrokerMetric,
    );
    const metricsSnapshot = snapshotFromSamples(twoNodes, 'shop', 0);
    expect(metricsSnapshot.queues.get(ORDERS)).toMatchObject({
      ready: 5,
      published: 420,
      deliverGet: 210,
    });
  });
});

describe('withMetrics', () => {
  const node = (id: string, kind: 'queue' | 'exchange', extra: Partial<TopologyNode> = {}) =>
    ({
      id,
      kind,
      vhost: 'shop',
      name: id,
      type: 'classic',
      durable: true,
      autoDelete: false,
      arguments: {},
      effectivePolicy: {},
      builtin: false,
      ...extra,
    }) as TopologyNode;

  it('puts Prometheus stats over management stats', () => {
    const [queueNode] = withMetrics(
      [node(ORDERS, 'queue', { stats: { messages: 1, state: 'running' } })],
      new Map([[ORDERS, { messages: 4, publishIn: 2 }]]),
      true,
    );
    expect(queueNode?.stats).toEqual({
      messages: 4,
      state: 'running',
      publishIn: 2,
      deliver: 0,
      ack: 0,
      redeliver: 0,
    });
  });

  it('shows idle nodes with rates of 0 once rates are known', () => {
    const [exchangeNode] = withMetrics([node(IN, 'exchange')], new Map(), true);
    expect(exchangeNode?.stats).toEqual({ publishIn: 0, publishOut: 0 });
  });

  it('leaves nodes alone before rates are known, and never touches missing or remote nodes', () => {
    const nodes = [node(IN, 'exchange'), node('x:shop/gone', 'exchange', { missing: true })];
    expect(withMetrics(nodes, new Map(), false)).toEqual(nodes);
    expect(withMetrics([nodes[1]!], new Map(), true)).toEqual([nodes[1]]);
  });

  it('drops stats of objects that are not in the graph', () => {
    const out = withMetrics([node(IN, 'exchange')], new Map([[ORDERS, { messages: 4 }]]), false);
    expect(out.map((node) => node.id)).toEqual([IN]);
    expect(out[0]?.stats).toBeUndefined();
  });
});

describe('PrometheusClient', () => {
  const answering = (status: number, body = '') => {
    const urls: string[] = [];
    const fetch = (url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(body, { status }));
    };
    return { urls, fetch };
  };

  it('asks one vhost for the families the graph needs', async () => {
    const stub = answering(200, SCRAPE);
    const client = new PrometheusClient({ url: 'http://rabbit:15692/metrics/', fetch: stub.fetch });
    await expect(client.detailed('/')).resolves.toBe(SCRAPE);
    const url = new URL(stub.urls[0]!);
    expect(url.origin + url.pathname).toBe('http://rabbit:15692/metrics/detailed');
    expect(url.searchParams.get('vhost')).toBe('/');
    expect(url.searchParams.getAll('family')).toContain('queue_exchange_metrics');
  });

  it('explains a listener without the detailed endpoint', async () => {
    const client = new PrometheusClient({
      url: 'http://rabbit:15692',
      fetch: answering(404).fetch,
    });
    await expect(client.detailed('/')).rejects.toThrow(/3\.10 or later/);
  });

  it('points to port 15692 when given the management listener, which answers 406', async () => {
    const client = new PrometheusClient({
      url: 'http://rabbit:15672',
      fetch: answering(406).fetch,
    });
    await expect(client.detailed('/')).rejects.toThrow(/usually port 15692/);
  });

  it('names the endpoint that cannot be reached', async () => {
    const refused = Object.assign(new TypeError('fetch failed'), {
      cause: Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }),
    });
    const client = new PrometheusClient({
      url: 'http://rabbit:15692',
      fetch: () => Promise.reject(refused),
    });
    const error = await client.detailed('/').catch((error: unknown) => error);
    expect(error).toBeInstanceOf(PrometheusError);
    expect((error as Error).message).toBe('Cannot reach http://rabbit:15692 (ECONNREFUSED)');
  });
});
