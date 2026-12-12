import { versionAtLeast } from '../management/version.js';
import { exchangeId, queueId, type NodeStats } from '../topology/model.js';
import {
  EXCHANGE_PUBLISHED,
  QUEUE_COUNTERS,
  QUEUE_GAUGES,
  ROUTED,
  TRAFFIC_METRICS_SINCE,
} from './broker-metrics.js';
import type { Sample } from './prometheus-text.js';

/**
 * The names `rabbitmq_prometheus` gives the same metrics: `/metrics/detailed` and
 * `/metrics/per-object` (or `/metrics` with per-object metrics on). A server may have scraped
 * either; the detailed ones win when it has both.
 */
const DETAILED = 'rabbitmq_detailed_';
const PER_OBJECT = 'rabbitmq_';
const PREFIXES = [DETAILED, PER_OBJECT] as const;
type Prefix = (typeof PREFIXES)[number];

/** Rates over the last minute – needs a scrape interval of 30 s or less (two samples). */
const RATE_WINDOW = '1m';
/** Marks which rate a series of the combined rates query is part of, e.g. `rabbitmq_:ack:queue_messages_acked_total`. */
const RATE_LABEL = 'rabbit_ui_rate';

type Rate = 'deliver' | 'ack' | 'redeliver' | 'exchangeIn' | 'routed';

const COUNTER_RATE: Record<string, Rate> = {
  deliverGet: 'deliver',
  acked: 'ack',
  redelivered: 'redeliver',
};

/** Which counters make each rate, and the labels a rate is kept per. */
const RATES: Record<Rate, { metrics: string[]; by: string }> = {
  deliver: { metrics: countersOf('deliver'), by: 'queue' },
  ack: { metrics: countersOf('ack'), by: 'queue' },
  redeliver: { metrics: countersOf('redeliver'), by: 'queue' },
  exchangeIn: { metrics: [EXCHANGE_PUBLISHED], by: 'exchange' },
  routed: { metrics: [ROUTED], by: 'exchange, queue' },
};

function countersOf(rate: Rate): string[] {
  return Object.keys(QUEUE_COUNTERS).filter(
    (metric) => COUNTER_RATE[QUEUE_COUNTERS[metric]!] === rate,
  );
}

/** One label matcher: `name="value"`, also `!=`, `=~` and `!~`. */
const MATCHER = String.raw`\s*[a-zA-Z_][a-zA-Z0-9_]*\s*(?:=~|!~|!=|=)\s*"(?:[^"\\\n]|\\.)*"\s*`;
const SELECTOR = new RegExp(`^(?:${MATCHER}(?:,${MATCHER})*,?)?\\s*$`);

/**
 * Whether `text` is a list of PromQL label matchers without braces, e.g.
 * `job="rabbitmq", rabbitmq_cluster="prod-eu"` – nothing else can get into a query.
 */
export function isLabelSelector(text: string): boolean {
  return SELECTOR.test(text);
}

/** `value` as a PromQL string literal. */
function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A vector selector for any of `names`, in `vhost`, narrowed by the connection's selector. */
function series(names: readonly string[], vhost: string | undefined, selector: string): string {
  const matchers = [
    `__name__=~${quote(names.map(escapeRegex).join('|'))}`,
    ...(vhost === undefined ? [] : [`vhost=${quote(vhost)}`]),
    ...(selector.trim() ? [selector.trim().replace(/,$/, '')] : []),
  ];
  return `{${matchers.join(', ')}}`;
}

export interface PromqlQueries {
  /** Queue counts, the largest per queue and metric name – both name styles. */
  counts: string;
  /** Every counter's rate in both name styles, per object, told apart by `rabbit_ui_rate`. */
  rates: string;
  /** The RabbitMQ versions reporting: traffic counters exist from 4.0. */
  versions: string;
}

/** What to ask a Prometheus server for one vhost of the cluster `selector` picks. */
export function promqlQueries(selector: string, vhost: string): PromqlQueries {
  const gauges = PREFIXES.flatMap((prefix) =>
    Object.keys(QUEUE_GAUGES).map((metric) => prefix + metric),
  );
  // One term per metric: rate() drops the name, so two metrics of one queue would collide
  const rates = PREFIXES.flatMap((prefix) =>
    (Object.entries(RATES) as Array<[Rate, (typeof RATES)[Rate]]>).flatMap(
      ([rate, { metrics, by }]) =>
        metrics.map(
          (metric) =>
            `label_replace(sum by (${by}) (rate(${series([prefix + metric], vhost, selector)}[${RATE_WINDOW}])), ${quote(RATE_LABEL)}, ${quote(`${prefix}:${rate}:${metric}`)}, "", "")`,
        ),
    ),
  );
  return {
    counts: `max by (__name__, queue) (${series(gauges, vhost, selector)})`,
    rates: rates.join(' or '),
    versions: `count by (rabbitmq_version) (${series(['rabbitmq_build_info'], undefined, selector)})`,
  };
}

export interface PromqlAnswers {
  counts: readonly Sample[];
  rates: readonly Sample[];
  versions: readonly Sample[];
}

export interface PromqlStats {
  stats: Map<string, NodeStats>;
  /** Every reporting node runs RabbitMQ 4.0+, so the rates are there. */
  traffic: boolean;
}

function rateOf(sample: Sample): { prefix: Prefix; rate: Rate } | undefined {
  const [prefix, rate] = (sample.labels[RATE_LABEL] ?? '').split(':');
  return PREFIXES.includes(prefix as Prefix) && rate !== undefined && rate in RATES
    ? { prefix: prefix as Prefix, rate: rate as Rate }
    : undefined;
}

function add(
  stats: Map<string, NodeStats>,
  id: string,
  field: 'publishIn' | 'publishOut' | Exclude<Rate, 'exchangeIn' | 'routed'>,
  value: number,
) {
  const nodeStats = stats.get(id) ?? {};
  stats.set(id, { ...nodeStats, [field]: (nodeStats[field] ?? 0) + value });
}

/**
 * The stats of each object of `vhost` from the answers to `promqlQueries`. Counts are always
 * there; rates only when every node reports traffic counters, as with the nodes' endpoints.
 */
export function statsFromPromql(answers: PromqlAnswers, vhost: string): PromqlStats {
  const usesDetailed = [...answers.counts, ...answers.rates].some(
    (sample) => sample.name.startsWith(DETAILED) || rateOf(sample)?.prefix === DETAILED,
  );
  const prefix: Prefix = usesDetailed ? DETAILED : PER_OBJECT;
  const stats = new Map<string, NodeStats>();
  for (const count of answers.counts) {
    const gauge = count.name.startsWith(prefix)
      ? QUEUE_GAUGES[count.name.slice(prefix.length)]
      : undefined;
    const queue = count.labels.queue;
    if (gauge !== undefined && queue !== undefined && Number.isFinite(count.value)) {
      const id = queueId(vhost, queue);
      stats.set(id, { ...stats.get(id), [gauge]: count.value });
    }
  }

  const versions = answers.versions.map((version) => version.labels.rabbitmq_version);
  const traffic =
    versions.length > 0 &&
    versions.every(
      (version) => version !== undefined && versionAtLeast(version, TRAFFIC_METRICS_SINCE),
    );
  if (!traffic) {
    return { stats, traffic };
  }
  for (const rate of answers.rates) {
    const which = rateOf(rate);
    if (which?.prefix !== prefix || !Number.isFinite(rate.value)) {
      continue;
    }
    const { queue } = rate.labels;
    // Prometheus drops empty labels: a series kept per exchange without one is the default exchange
    const exchange = exchangeId(vhost, rate.labels.exchange ?? '');
    if (which.rate === 'routed') {
      if (queue !== undefined) {
        add(stats, queueId(vhost, queue), 'publishIn', rate.value);
      }
      add(stats, exchange, 'publishOut', rate.value);
    } else if (which.rate === 'exchangeIn') {
      add(stats, exchange, 'publishIn', rate.value);
    } else if (queue !== undefined) {
      add(stats, queueId(vhost, queue), which.rate, rate.value);
    }
  }
  return { stats, traffic };
}
