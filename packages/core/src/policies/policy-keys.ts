import type { ArgType } from '../topology/queue-arguments.js';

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
