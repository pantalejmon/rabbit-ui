import type { Binding, Exchange, Policy, Queue } from '../src/management/resources.dto.js';

const VHOST = 'shop';
const exchange = (name: string, type: string, extra: Partial<Exchange> = {}): Exchange => ({
  name,
  vhost: VHOST,
  type,
  durable: true,
  auto_delete: false,
  internal: false,
  arguments: {},
  ...extra,
});
const queue = (name: string, extra: Partial<Queue> = {}): Queue => ({
  name,
  vhost: VHOST,
  durable: true,
  auto_delete: false,
  arguments: {},
  type: 'classic',
  ...extra,
});
const binding = (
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
  vhost: VHOST,
  arguments: args,
  properties_key: routing_key || '~',
});

/** Mirrors dev/rabbitmq/definitions.a.json (shop vhost). */
export const fixture = {
  exchanges: [
    exchange('', 'direct'),
    exchange('amq.topic', 'topic'),
    exchange('orders', 'topic', { arguments: { 'alternate-exchange': 'orders.unrouted' } }),
    exchange('orders.unrouted', 'fanout'),
    exchange('orders.dlx', 'fanout'),
    exchange('payments', 'direct', { policy: 'orders-ae' }),
    exchange('notifications', 'fanout'),
    exchange('audit', 'topic', { internal: true }),
    exchange('events.headers', 'headers'),
    exchange('hash', 'x-consistent-hash'),
  ],
  queues: [
    queue('orders.created', {
      type: 'quorum',
      arguments: { 'x-queue-type': 'quorum', 'x-dead-letter-exchange': 'orders.dlx' },
      messages: 3,
      consumers: 0,
    }),
    queue('orders.shipped'),
    queue('orders.unrouted'),
    queue('orders.dlq'),
    queue('payments.incoming', { type: 'quorum' }),
    queue('payments.refunds', {
      policy: 'payments-dlx',
      effective_policy_definition: { 'dead-letter-exchange': 'orders.dlx' },
    }),
    queue('notifications.email'),
    queue('notifications.sms'),
    queue('audit.log', { type: 'stream' }),
    queue('events.eu'),
    queue('broken', { arguments: { 'x-dead-letter-exchange': 'gone' } }),
  ],
  bindings: [
    binding('orders', 'orders.created', 'order.created'),
    binding('orders', 'orders.shipped', 'order.*.shipped'),
    binding('orders', 'audit', '#', 'exchange'),
    binding('orders.unrouted', 'orders.unrouted'),
    binding('orders.dlx', 'orders.dlq'),
    binding('payments', 'payments.incoming', 'payment.incoming'),
    binding('payments', 'payments.refunds', 'payment.refund'),
    binding('notifications', 'notifications.email'),
    binding('notifications', 'notifications.sms'),
    binding('audit', 'audit.log', '#'),
    binding('events.headers', 'events.eu', '', 'queue', {
      'x-match': 'any',
      region: 'eu',
      country: 'pl',
    }),
    binding('hash', 'orders.dlq', '1'),
    binding('', 'orders.created', 'orders.created'),
    binding('', 'orders.dlq', 'orders.dlq'),
  ],
  policies: [
    {
      vhost: VHOST,
      name: 'payments-dlx',
      pattern: '^payments\\.',
      'apply-to': 'queues',
      priority: 1,
      definition: { 'dead-letter-exchange': 'orders.dlx' },
    },
    {
      vhost: VHOST,
      name: 'orders-ae',
      pattern: '^payments$',
      'apply-to': 'exchanges',
      priority: 0,
      definition: { 'alternate-exchange': 'orders.unrouted' },
    },
  ] satisfies Policy[],
};
