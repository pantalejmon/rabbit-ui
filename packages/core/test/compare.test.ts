import { describe, expect, it } from 'vitest';
import { alignmentDefinitions, compareTopology } from '../src/definitions/compare.logic.js';
import type { Definitions } from '../src/management/resources.dto.js';

const exchange = (name: string, vhost = 'shop', extra = {}) => ({
  name,
  vhost,
  type: 'topic',
  durable: true,
  auto_delete: false,
  internal: false,
  arguments: {},
  ...extra,
});
const queue = (name: string, vhost = 'shop', args: Record<string, unknown> = {}) => ({
  name,
  vhost,
  durable: true,
  auto_delete: false,
  arguments: args,
});
const binding = (source: string, destination: string, vhost = 'shop') => ({
  source,
  vhost,
  destination,
  destination_type: 'queue' as const,
  routing_key: '#',
  arguments: {},
});

const statusOf = (items: ReturnType<typeof compareTopology>) =>
  Object.fromEntries(items.map((item) => [item.label, [item.status, item.action]]));

describe('compareTopology', () => {
  it('sorts items into only-source, only-target, changed and same', () => {
    const source: Definitions = {
      exchanges: [exchange('orders'), exchange('payments')],
      queues: [queue('orders.created', 'shop', { 'x-queue-type': 'quorum' }), queue('new')],
      policies: [
        {
          name: 'ttl',
          vhost: 'shop',
          pattern: '.*',
          'apply-to': 'queues',
          priority: 1,
          definition: { 'message-ttl': 1000 },
        },
      ],
    };
    const target: Definitions = {
      exchanges: [exchange('orders'), exchange('payments', 'shop', { type: 'direct' })],
      queues: [queue('orders.created', 'shop', { 'x-queue-type': 'classic' }), queue('old')],
      policies: [
        {
          name: 'ttl',
          vhost: 'shop',
          pattern: '.*',
          'apply-to': 'queues',
          priority: 1,
          definition: { 'message-ttl': 5000 },
        },
      ],
    };
    expect(statusOf(compareTopology(source, target))).toEqual({
      'orders · shop': ['same', 'none'],
      'payments · shop': ['changed', 'recreate'],
      'orders.created · shop': ['changed', 'recreate'],
      'new · shop': ['only-source', 'import'],
      'old · shop': ['only-target', 'manual'],
      'ttl · shop': ['changed', 'import'],
    });
  });

  it('names the fields that differ', () => {
    const [item] = compareTopology(
      { exchanges: [exchange('x', 'shop', { type: 'direct', durable: false })] },
      { exchanges: [exchange('x')] },
    );
    expect(item?.fields).toEqual(['type', 'durable']);
  });

  it('compares two vhosts as if the source lived in the target vhost', () => {
    const items = compareTopology(
      { queues: [queue('a', 'staging')], bindings: [binding('x', 'a', 'staging')] },
      { queues: [queue('a', 'prod')], bindings: [] },
      { sourceVhost: 'staging', targetVhost: 'prod' },
    );
    expect(statusOf(items)).toEqual({
      'a · prod': ['same', 'none'],
      'x → a [#] · prod': ['only-source', 'import'],
    });
    expect(items[1]?.source?.vhost).toBe('prod');
  });

  it('refuses a vhost on one side only', () => {
    expect(() => compareTopology({}, {}, { sourceVhost: 'a' })).toThrow(/both sides/);
  });

  it('leaves out built-in exchanges, internal objects and default bindings', () => {
    const live: Definitions = {
      exchanges: [
        exchange(''),
        exchange('amq.topic'),
        exchange('federation: orders', 'shop', {
          arguments: { 'x-internal-purpose': 'federation' },
        }),
      ],
      queues: [queue('fed: q', 'shop', { 'x-internal-purpose': 'federation' })],
      bindings: [binding('', 'orders.created')],
    };
    expect(compareTopology(live, {})).toEqual([]);
  });

  it('treats a missing x-queue-type as classic', () => {
    const items = compareTopology(
      { queues: [queue('q', 'shop', { 'x-queue-type': 'classic' })] },
      { queues: [queue('q')] },
    );
    expect(items[0]?.status).toBe('same');
  });

  it('treats an exchange without internal, as RabbitMQ 4.2 exports it, as not internal', () => {
    const { internal: _, ...exported } = exchange('orders');
    const items = compareTopology({ exchanges: [exported] }, { exchanges: [exchange('orders')] });
    expect(items[0]?.status).toBe('same');
    expect(
      compareTopology(
        { exchanges: [exported] },
        { exchanges: [exchange('orders', 'shop', { internal: true })] },
      )[0]?.fields,
    ).toEqual(['internal']);
  });

  it('exports queues as the source has them, x-queue-type included', () => {
    const items = compareTopology(
      { queues: [queue('q', 'shop', { 'x-queue-type': 'classic' })] },
      {},
    );
    expect(alignmentDefinitions(items).queues).toEqual([
      queue('q', 'shop', { 'x-queue-type': 'classic' }),
    ]);
  });

  it('compares parameter URIs without their passwords and keeps masked ones out of imports', () => {
    const shovel = (uri: string) => ({
      name: 's',
      vhost: 'shop',
      component: 'shovel',
      value: { 'src-uri': uri, 'src-queue': 'q' },
    });
    const fromFile = compareTopology(
      { parameters: [shovel('amqp://u:secret@a/%2F')] },
      { parameters: [shovel('amqp://u:***@a/%2F')] },
    );
    expect(fromFile[0]?.status).toBe('same');

    const fromLive = compareTopology({ parameters: [shovel('amqp://u:***@a/%2F')] }, {});
    expect(fromLive[0]).toMatchObject({ status: 'only-source', action: 'manual' });
  });
});

describe('alignmentDefinitions', () => {
  it('contains only what an import can apply, in the target vhost', () => {
    const items = compareTopology(
      {
        exchanges: [exchange('x', 'staging', { type: 'direct' })],
        queues: [queue('new', 'staging')],
      },
      { exchanges: [exchange('x', 'prod')], queues: [queue('gone', 'prod')] },
      { sourceVhost: 'staging', targetVhost: 'prod' },
    );
    expect(alignmentDefinitions(items)).toEqual({ queues: [queue('new', 'prod')] });
  });

  it('is empty when nothing can be imported', () => {
    expect(alignmentDefinitions([])).toEqual({});
  });
});
