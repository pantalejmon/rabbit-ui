import type { Binding, Exchange, Policy, Queue } from '../src/management/resources.js';

const V = 'shop';
const x = (name: string, type: string, extra: Partial<Exchange> = {}): Exchange => ({
  name,
  vhost: V,
  type,
  durable: true,
  auto_delete: false,
  internal: false,
  arguments: {},
  ...extra,
});
const q = (name: string, extra: Partial<Queue> = {}): Queue => ({
  name,
  vhost: V,
  durable: true,
  auto_delete: false,
  arguments: {},
  type: 'classic',
  ...extra,
});
const b = (
  source: string,
  destination: string,
  routing_key = '',
  destination_type: Binding['destination_type'] = 'queue',
  args = {},
): Binding => ({
  source,
  destination,
  routing_key,
  destination_type,
  vhost: V,
  arguments: args,
  properties_key: routing_key || '~',
});

/** Mirrors dev/rabbitmq/definitions.a.json (shop vhost). */
export const fixture = {
  exchanges: [
    x('', 'direct'),
    x('amq.topic', 'topic'),
    x('orders', 'topic', { arguments: { 'alternate-exchange': 'orders.unrouted' } }),
    x('orders.unrouted', 'fanout'),
    x('orders.dlx', 'fanout'),
    x('payments', 'direct', { policy: 'orders-ae' }),
    x('notifications', 'fanout'),
    x('audit', 'topic', { internal: true }),
    x('events.headers', 'headers'),
    x('hash', 'x-consistent-hash'),
  ],
  queues: [
    q('orders.created', {
      type: 'quorum',
      arguments: { 'x-queue-type': 'quorum', 'x-dead-letter-exchange': 'orders.dlx' },
      messages: 3,
      consumers: 0,
    }),
    q('orders.shipped'),
    q('orders.unrouted'),
    q('orders.dlq'),
    q('payments.incoming', { type: 'quorum' }),
    q('payments.refunds', {
      policy: 'payments-dlx',
      effective_policy_definition: { 'dead-letter-exchange': 'orders.dlx' },
    }),
    q('notifications.email'),
    q('notifications.sms'),
    q('audit.log', { type: 'stream' }),
    q('events.eu'),
    q('broken', { arguments: { 'x-dead-letter-exchange': 'gone' } }),
  ],
  bindings: [
    b('orders', 'orders.created', 'order.created'),
    b('orders', 'orders.shipped', 'order.*.shipped'),
    b('orders', 'audit', '#', 'exchange'),
    b('orders.unrouted', 'orders.unrouted'),
    b('orders.dlx', 'orders.dlq'),
    b('payments', 'payments.incoming', 'payment.incoming'),
    b('payments', 'payments.refunds', 'payment.refund'),
    b('notifications', 'notifications.email'),
    b('notifications', 'notifications.sms'),
    b('audit', 'audit.log', '#'),
    b('events.headers', 'events.eu', '', 'queue', {
      'x-match': 'any',
      region: 'eu',
      country: 'pl',
    }),
    b('hash', 'orders.dlq', '1'),
    b('', 'orders.created', 'orders.created'),
    b('', 'orders.dlq', 'orders.dlq'),
  ],
  policies: [
    {
      vhost: V,
      name: 'payments-dlx',
      pattern: '^payments\\.',
      'apply-to': 'queues',
      priority: 1,
      definition: { 'dead-letter-exchange': 'orders.dlx' },
    },
    {
      vhost: V,
      name: 'orders-ae',
      pattern: '^payments$',
      'apply-to': 'exchanges',
      priority: 0,
      definition: { 'alternate-exchange': 'orders.unrouted' },
    },
  ] satisfies Policy[],
};
