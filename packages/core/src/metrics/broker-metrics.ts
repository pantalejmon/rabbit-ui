import { versionAtLeast } from '../management/version.js';
import { exchangeId, queueId, type NodeStats, type TopologyNode } from '../topology/model.js';
import type { Sample } from './prometheus-text.js';

/**
 * Metric families requested from `rabbitmq_prometheus` at `/metrics/detailed`: queue counts and
 * consumers, deliveries, and publishes per exchange and per exchange → queue route. The last three
 * exist from RabbitMQ 4.0; older brokers answer them with nothing.
 */
export const DETAILED_FAMILIES = [
  'queue_coarse_metrics',
  'queue_metrics',
  'queue_delivery_metrics',
  'exchange_metrics',
  'queue_exchange_metrics',
] as const;

const PREFIX = 'rabbitmq_detailed_';
const MS_PER_S = 1000;

/** Counters and gauges of one queue at one moment. Counters are totals since the queue started. */
interface QueueSample {
  messages?: number;
  ready?: number;
  unacked?: number;
  consumers?: number;
  consumerUtilisation?: number;
  published: number;
  deliverGet: number;
  acked: number;
  redelivered: number;
}

interface ExchangeSample {
  published: number;
  routed: number;
}

/** What the broker reported at `at` (ms), by topology node id. */
export interface MetricsSnapshot {
  at: number;
  queues: ReadonlyMap<string, QueueSample>;
  exchanges: ReadonlyMap<string, ExchangeSample>;
}

type QueueGauge = 'messages' | 'ready' | 'unacked' | 'consumers' | 'consumerUtilisation';
type QueueCounter = 'deliverGet' | 'acked' | 'redelivered';

export const QUEUE_GAUGES: Record<string, QueueGauge> = {
  queue_messages: 'messages',
  queue_messages_ready: 'ready',
  queue_messages_unacked: 'unacked',
  queue_consumers: 'consumers',
  queue_consumer_utilisation: 'consumerUtilisation',
};

/** Deliveries with and without acks, and basic.get with and without acks, add up to deliver_get. */
export const QUEUE_COUNTERS: Record<string, QueueCounter> = {
  queue_messages_delivered_total: 'deliverGet',
  queue_messages_delivered_ack_total: 'deliverGet',
  queue_get_total: 'deliverGet',
  queue_get_ack_total: 'deliverGet',
  queue_messages_acked_total: 'acked',
  queue_messages_redelivered_total: 'redelivered',
};

export const EXCHANGE_PUBLISHED = 'exchange_messages_published_total';
export const ROUTED = 'queue_exchange_messages_published_total';
/** Every endpoint reports it, labelled with the node's RabbitMQ version. */
const BUILD_INFO = 'rabbitmq_build_info';
/** The first version whose detailed endpoint has the traffic families. */
export const TRAFFIC_METRICS_SINCE = '4.0.0';

/** The metric names a snapshot reads – pass to the parser to skip everything else. */
export function isBrokerMetric(name: string): boolean {
  if (name === BUILD_INFO) {
    return true;
  }
  if (!name.startsWith(PREFIX)) {
    return false;
  }
  const short = name.slice(PREFIX.length);
  return (
    short in QUEUE_GAUGES ||
    short in QUEUE_COUNTERS ||
    short === EXCHANGE_PUBLISHED ||
    short === ROUTED
  );
}

/**
 * Whether one endpoint's reading has publish and delivery counters, i.e. its node runs RabbitMQ
 * 4.0 or later. Missing data cannot tell: an idle exchange has no samples on 4.x either.
 */
export function reportsTraffic(samples: readonly Sample[]): boolean {
  const version = samples.find((sample) => sample.name === BUILD_INFO)?.labels['rabbitmq_version'];
  return version !== undefined && versionAtLeast(version, TRAFFIC_METRICS_SINCE);
}

const emptyQueue = (): QueueSample => ({ published: 0, deliverGet: 0, acked: 0, redelivered: 0 });
const emptyExchange = (): ExchangeSample => ({ published: 0, routed: 0 });

function entry<TValue>(map: Map<string, TValue>, key: string, create: () => TValue): TValue {
  let value = map.get(key);
  if (!value) {
    value = create();
    map.set(key, value);
  }
  return value;
}

/**
 * Collects samples of one vhost – from one or several nodes of a cluster, each reporting the
 * objects it hosts. Counters from several nodes add up; a gauge reported twice keeps the larger.
 */
export function snapshotFromSamples(
  samples: readonly Sample[],
  vhost: string,
  at: number,
): MetricsSnapshot {
  const queues = new Map<string, QueueSample>();
  const exchanges = new Map<string, ExchangeSample>();
  for (const sample of samples) {
    if (sample.labels.vhost !== vhost || !sample.name.startsWith(PREFIX)) {
      continue;
    }
    const short = sample.name.slice(PREFIX.length);
    const { queue, exchange } = sample.labels;
    if (short === ROUTED && queue !== undefined && exchange !== undefined) {
      entry(queues, queueId(vhost, queue), emptyQueue).published += sample.value;
      entry(exchanges, exchangeId(vhost, exchange), emptyExchange).routed += sample.value;
    } else if (short === EXCHANGE_PUBLISHED && exchange !== undefined) {
      entry(exchanges, exchangeId(vhost, exchange), emptyExchange).published += sample.value;
    } else if (queue !== undefined && short in QUEUE_COUNTERS) {
      entry(queues, queueId(vhost, queue), emptyQueue)[QUEUE_COUNTERS[short]!] += sample.value;
    } else if (queue !== undefined && short in QUEUE_GAUGES) {
      const queueSample = entry(queues, queueId(vhost, queue), emptyQueue);
      const key = QUEUE_GAUGES[short]!;
      queueSample[key] = Math.max(queueSample[key] ?? sample.value, sample.value);
    }
  }
  return { at, queues, exchanges };
}

/**
 * Per second between two readings of a counter. A counter that went down was reset – the queue
 * was declared again or its node restarted – so everything counted since then is new. Without an
 * earlier reading of the object the increase is unknown, and taken as none: its counter may hold
 * a long history.
 */
function rate(previous: number | undefined, current: number, seconds: number): number {
  if (previous === undefined) {
    return 0;
  }
  return (current < previous ? current : current - previous) / seconds;
}

/**
 * The stats of each node: counts from `current`; rates from the counters' change since
 * `previous` – none without an earlier snapshot, as a counter alone says nothing about a rate.
 */
export function statsFromSnapshots(
  previous: MetricsSnapshot | undefined,
  current: MetricsSnapshot,
): Map<string, NodeStats> {
  const seconds = previous ? (current.at - previous.at) / MS_PER_S : 0;
  const withRates = seconds > 0;
  const stats = new Map<string, NodeStats>();
  for (const [id, queueSample] of current.queues) {
    const before = previous?.queues.get(id);
    const { published, deliverGet, acked, redelivered, ...gauges } = queueSample;
    stats.set(id, {
      ...gauges,
      ...(withRates && {
        publishIn: rate(before?.published, published, seconds),
        deliver: rate(before?.deliverGet, deliverGet, seconds),
        ack: rate(before?.acked, acked, seconds),
        redeliver: rate(before?.redelivered, redelivered, seconds),
      }),
    });
  }
  if (withRates) {
    for (const [id, exchangeSample] of current.exchanges) {
      const before = previous!.exchanges.get(id);
      stats.set(id, {
        publishIn: rate(before?.published, exchangeSample.published, seconds),
        publishOut: rate(before?.routed, exchangeSample.routed, seconds),
      });
    }
  }
  return stats;
}

/**
 * Puts Prometheus stats onto the graph's nodes, over what the management API reported. Only nodes
 * already in the graph get stats, so metrics of objects the user cannot see are dropped. With
 * rates known, nodes without any traffic show 0 rather than nothing: Prometheus only lists an
 * exchange or a route once a message passed it.
 */
export function withMetrics(
  nodes: readonly TopologyNode[],
  stats: ReadonlyMap<string, NodeStats>,
  ratesKnown: boolean,
): TopologyNode[] {
  return nodes.map((node) => {
    if (node.kind === 'remote' || node.missing) {
      return node;
    }
    const idle: NodeStats = !ratesKnown
      ? {}
      : node.kind === 'queue'
        ? { publishIn: 0, deliver: 0, ack: 0, redeliver: 0 }
        : { publishIn: 0, publishOut: 0 };
    const reported = stats.get(node.id);
    if (!reported && !ratesKnown) {
      return node;
    }
    return { ...node, stats: { ...node.stats, ...idle, ...reported } };
  });
}
