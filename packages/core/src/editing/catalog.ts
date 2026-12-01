import type { Arguments } from '../types.js';

export type QueueKind = 'classic' | 'quorum' | 'stream';

export type ArgType = 'int' | 'string' | 'bool' | 'enum' | 'duration';

export interface ArgSpec {
  key: string;
  label: string;
  type: ArgType;
  /** Queue types the argument is valid for. */
  appliesTo: readonly QueueKind[];
  options?: readonly string[];
  unit?: string;
  help: string;
  /** The equivalent policy key, when one exists. */
  policyKey?: string;
}

/**
 * Queue arguments rabbit-ui offers as form fields. Anything else can still be
 * entered as a raw argument.
 */
export const QUEUE_ARGS: readonly ArgSpec[] = [
  {
    key: 'x-message-ttl',
    label: 'Message TTL',
    type: 'int',
    unit: 'ms',
    appliesTo: ['classic', 'quorum'],
    policyKey: 'message-ttl',
    help: 'Messages older than this are discarded or dead-lettered.',
  },
  {
    key: 'x-expires',
    label: 'Queue expiry',
    type: 'int',
    unit: 'ms',
    appliesTo: ['classic', 'quorum'],
    policyKey: 'expires',
    help: 'Delete the queue after it has been unused for this long.',
  },
  {
    key: 'x-max-length',
    label: 'Max length',
    type: 'int',
    unit: 'messages',
    appliesTo: ['classic', 'quorum'],
    policyKey: 'max-length',
    help: 'Maximum number of ready messages.',
  },
  {
    key: 'x-max-length-bytes',
    label: 'Max length',
    type: 'int',
    unit: 'bytes',
    appliesTo: ['classic', 'quorum', 'stream'],
    policyKey: 'max-length-bytes',
    help: 'Maximum total size of message bodies (streams: retention size).',
  },
  {
    key: 'x-overflow',
    label: 'Overflow',
    type: 'enum',
    options: ['drop-head', 'reject-publish', 'reject-publish-dlx'],
    appliesTo: ['classic', 'quorum'],
    policyKey: 'overflow',
    help: 'What happens when a length limit is reached. reject-publish-dlx: classic queues only.',
  },
  {
    key: 'x-dead-letter-exchange',
    label: 'Dead-letter exchange',
    type: 'string',
    appliesTo: ['classic', 'quorum'],
    policyKey: 'dead-letter-exchange',
    help: 'Rejected, expired and dropped messages are republished here. Empty = default exchange.',
  },
  {
    key: 'x-dead-letter-routing-key',
    label: 'Dead-letter routing key',
    type: 'string',
    appliesTo: ['classic', 'quorum'],
    policyKey: 'dead-letter-routing-key',
    help: 'Replaces the routing key when dead-lettering. Unset = original key.',
  },
  {
    key: 'x-dead-letter-strategy',
    label: 'Dead-letter strategy',
    type: 'enum',
    options: ['at-most-once', 'at-least-once'],
    appliesTo: ['quorum'],
    policyKey: 'dead-letter-strategy',
    help: 'at-least-once needs overflow = reject-publish.',
  },
  {
    key: 'x-delivery-limit',
    label: 'Delivery limit',
    type: 'int',
    appliesTo: ['quorum'],
    policyKey: 'delivery-limit',
    help: 'Messages redelivered more often are dead-lettered or dropped. RabbitMQ 4 defaults to 20.',
  },
  {
    key: 'x-single-active-consumer',
    label: 'Single active consumer',
    type: 'bool',
    appliesTo: ['classic', 'quorum', 'stream'],
    help: 'Only one consumer receives messages at a time; others take over on failure.',
  },
  {
    key: 'x-max-priority',
    label: 'Max priority',
    type: 'int',
    appliesTo: ['classic'],
    help: 'Enables message priorities 0..n (1–255; 10 or less recommended).',
  },
  {
    key: 'x-quorum-initial-group-size',
    label: 'Initial replicas',
    type: 'int',
    appliesTo: ['quorum'],
    help: 'Number of replicas when the queue is created.',
  },
  {
    key: 'x-queue-leader-locator',
    label: 'Leader placement',
    type: 'enum',
    options: ['client-local', 'balanced'],
    appliesTo: ['quorum', 'stream'],
    policyKey: 'queue-leader-locator',
    help: 'Where the leader replica is placed.',
  },
  {
    key: 'x-max-age',
    label: 'Max age',
    type: 'duration',
    appliesTo: ['stream'],
    policyKey: 'max-age',
    help: 'Retention by age, e.g. 7D, 12h, 30m (Y, M, D, h, m, s).',
  },
  {
    key: 'x-stream-max-segment-size-bytes',
    label: 'Segment size',
    type: 'int',
    unit: 'bytes',
    appliesTo: ['stream'],
    policyKey: 'stream-max-segment-size-bytes',
    help: 'Size of stream segment files on disk.',
  },
  {
    key: 'x-initial-cluster-size',
    label: 'Initial replicas',
    type: 'int',
    appliesTo: ['stream'],
    policyKey: 'initial-cluster-size',
    help: 'Number of replicas when the stream is created.',
  },
];

export interface PolicyKeySpec {
  key: string;
  type: ArgType;
  options?: readonly string[];
  /** `queues` covers all queue types unless narrowed. */
  appliesTo: 'queues' | 'exchanges' | 'all';
  help: string;
  /** Operator policies only accept a subset of keys. */
  operator?: boolean;
}

export const POLICY_KEYS: readonly PolicyKeySpec[] = [
  {
    key: 'max-length',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Maximum number of ready messages.',
  },
  {
    key: 'max-length-bytes',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Maximum total size of message bodies.',
  },
  {
    key: 'overflow',
    type: 'enum',
    options: ['drop-head', 'reject-publish', 'reject-publish-dlx'],
    appliesTo: 'queues',
    help: 'Behaviour when a length limit is reached.',
  },
  {
    key: 'message-ttl',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Message TTL in milliseconds.',
  },
  {
    key: 'expires',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Delete unused queues after this many milliseconds.',
  },
  {
    key: 'dead-letter-exchange',
    type: 'string',
    appliesTo: 'queues',
    help: 'Dead-letter exchange.',
  },
  {
    key: 'dead-letter-routing-key',
    type: 'string',
    appliesTo: 'queues',
    help: 'Routing key used when dead-lettering.',
  },
  {
    key: 'dead-letter-strategy',
    type: 'enum',
    options: ['at-most-once', 'at-least-once'],
    appliesTo: 'queues',
    help: 'Quorum queues only.',
  },
  {
    key: 'delivery-limit',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Quorum queues: redelivery limit.',
  },
  {
    key: 'max-age',
    type: 'duration',
    appliesTo: 'queues',
    help: 'Streams: retention by age, e.g. 7D.',
  },
  {
    key: 'stream-max-segment-size-bytes',
    type: 'int',
    appliesTo: 'queues',
    help: 'Streams: segment size.',
  },
  {
    key: 'queue-leader-locator',
    type: 'enum',
    options: ['client-local', 'balanced'],
    appliesTo: 'queues',
    help: 'Leader placement for quorum queues and streams.',
  },
  {
    key: 'initial-cluster-size',
    type: 'int',
    appliesTo: 'queues',
    help: 'Streams: initial replica count.',
  },
  {
    key: 'target-group-size',
    type: 'int',
    appliesTo: 'queues',
    operator: true,
    help: 'Quorum queues: desired replica count (continuous membership reconciliation).',
  },
  {
    key: 'alternate-exchange',
    type: 'string',
    appliesTo: 'exchanges',
    help: 'Unroutable messages go to this exchange.',
  },
  {
    key: 'federation-upstream-set',
    type: 'string',
    appliesTo: 'all',
    help: 'Federate with this upstream set (all = every upstream).',
  },
  {
    key: 'federation-upstream',
    type: 'string',
    appliesTo: 'all',
    help: 'Federate with this single upstream.',
  },
];

export function queueKindOf(args: Arguments): QueueKind {
  const t = args['x-queue-type'];
  return t === 'quorum' || t === 'stream' ? t : 'classic';
}

/** Parses a form string into the argument's JSON type. */
export function coerceArg(spec: Pick<ArgSpec, 'type'>, raw: string): unknown {
  if (spec.type === 'int') return Number(raw);
  if (spec.type === 'bool') return raw === 'true';
  return raw;
}
