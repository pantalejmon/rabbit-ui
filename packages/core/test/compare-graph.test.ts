import { describe, expect, it } from 'vitest';
import { compareGraph } from '../src/definitions/compare-graph.js';
import type { Definitions } from '../src/management/resources.js';
import { exchangeId, queueId } from '../src/topology/model.js';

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
const binding = (source: string, destination: string, vhost = 'shop', routing_key = '#') => ({
  source,
  vhost,
  destination,
  destination_type: 'queue' as const,
  routing_key,
  arguments: {},
});
const scope = { sourceVhost: 'shop', targetVhost: 'shop' };

const statusById = (g: ReturnType<typeof compareGraph>) =>
  Object.fromEntries(Object.entries(g.marks).map(([id, m]) => [id, m.status]));

describe('compareGraph', () => {
  it('marks nodes and edges only in the source, only in the target, changed and the same', () => {
    const source: Definitions = {
      exchanges: [exchange('orders')],
      queues: [queue('orders.created'), queue('new'), queue('ttl', 'shop', { 'x-message-ttl': 1 })],
      bindings: [binding('orders', 'orders.created'), binding('orders', 'new')],
    };
    const target: Definitions = {
      exchanges: [exchange('orders')],
      queues: [queue('orders.created'), queue('old'), queue('ttl', 'shop', { 'x-message-ttl': 2 })],
      bindings: [binding('orders', 'orders.created'), binding('orders', 'old')],
    };
    const g = compareGraph(source, target, scope);
    const marks = statusById(g);
    expect(marks[exchangeId('shop', 'orders')]).toBe('same');
    expect(marks[queueId('shop', 'orders.created')]).toBe('same');
    expect(marks[queueId('shop', 'new')]).toBe('only-source');
    expect(marks[queueId('shop', 'old')]).toBe('only-target');
    expect(marks[queueId('shop', 'ttl')]).toBe('changed');
    expect(g.marks[queueId('shop', 'ttl')]?.fields).toEqual(['arguments']);

    const binds = g.topology.edges.filter((e) => e.kind === 'binding');
    expect(binds.map((e) => [e.target, marks[e.id]])).toEqual([
      [queueId('shop', 'new'), 'only-source'],
      [queueId('shop', 'old'), 'only-target'],
      [queueId('shop', 'orders.created'), 'same'],
    ]);
  });

  it('draws one node per object, the target version where both have it', () => {
    const g = compareGraph(
      { queues: [queue('q', 'shop', { 'x-max-length': 1 })] },
      { queues: [queue('q', 'shop', { 'x-max-length': 2 })] },
      scope,
    );
    expect(g.topology.nodes).toHaveLength(1);
    expect(g.topology.nodes[0]?.arguments).toEqual({ 'x-max-length': 2 });
  });

  it('marks a node changed when a policy changes how it behaves', () => {
    const policy = (ttl: number) => ({
      name: 'ttl',
      vhost: 'shop',
      pattern: '.*',
      'apply-to': 'queues',
      priority: 0,
      definition: { 'message-ttl': ttl },
    });
    const g = compareGraph(
      { queues: [queue('q')], policies: [policy(1)] },
      { queues: [queue('q')], policies: [policy(2)] },
      scope,
    );
    expect(g.marks[queueId('shop', 'q')]?.fields).toEqual(['effective policy']);
  });

  it('compares a dead-letter edge to an exchange that exists only in the target', () => {
    const dlq = queue('jobs', 'shop', { 'x-dead-letter-exchange': 'dlx' });
    const g = compareGraph(
      { queues: [dlq] },
      { queues: [dlq], exchanges: [exchange('dlx')] },
      scope,
    );
    const marks = statusById(g);
    expect(marks[exchangeId('shop', 'dlx')]).toBe('only-target');
    expect(marks[`d:${queueId('shop', 'jobs')}>${exchangeId('shop', 'dlx')}`]).toBe('same');
    expect(g.topology.nodes.find((n) => n.name === 'dlx')?.missing).toBeUndefined();
  });

  it('treats a classic queue with and without x-queue-type as the same', () => {
    const g = compareGraph(
      { queues: [queue('q', 'shop', { 'x-queue-type': 'classic' })] },
      { queues: [queue('q')] },
      scope,
    );
    expect(statusById(g)[queueId('shop', 'q')]).toBe('same');
  });

  it('draws built-in exchanges only where bindings use them, on both sides alike', () => {
    const g = compareGraph(
      { queues: [queue('q')], bindings: [binding('amq.topic', 'q')] },
      {
        exchanges: [exchange('amq.topic'), exchange('amq.direct', 'shop', { type: 'direct' })],
        queues: [queue('q')],
        bindings: [binding('amq.topic', 'q'), binding('', 'q', 'shop', 'q')],
      },
      scope,
    );
    expect(g.topology.nodes.map((n) => n.name).sort()).toEqual(['amq.topic', 'q']);
    expect(Object.values(g.marks).every((m) => m.status === 'same')).toBe(true);
  });

  it('keys header bindings by their arguments, so two on one key do not collide', () => {
    const header = (match: string) => ({
      ...binding('h', 'q', 'shop', ''),
      arguments: { a: match },
    });
    const g = compareGraph(
      {
        exchanges: [exchange('h', 'shop', { type: 'headers' })],
        queues: [queue('q')],
        bindings: [header('1'), header('2')],
      },
      {
        exchanges: [exchange('h', 'shop', { type: 'headers' })],
        queues: [queue('q')],
        bindings: [header('1')],
      },
      scope,
    );
    const binds = g.topology.edges.filter((e) => e.kind === 'binding');
    expect(binds.map((e) => g.marks[e.id]?.status)).toEqual(['same', 'only-source']);
  });

  it('moves the source into the target vhost', () => {
    const g = compareGraph(
      { queues: [queue('q', 'shop'), queue('other', 'elsewhere')] },
      { queues: [queue('q', 'staging')] },
      { sourceVhost: 'shop', targetVhost: 'staging' },
    );
    expect(statusById(g)).toEqual({ [queueId('staging', 'q')]: 'same' });
  });

  it('draws shovels with their endpoints and passwords masked', () => {
    const shovel = (dest: string) => ({
      component: 'shovel',
      name: 'move',
      vhost: 'shop',
      value: {
        'src-uri': 'amqp://u:secret@/shop',
        'src-queue': 'q',
        'dest-uri': 'amqp://u:secret@/shop',
        'dest-queue': dest,
      },
    });
    const g = compareGraph(
      { queues: [queue('q'), queue('a'), queue('b')], parameters: [shovel('a')] },
      { queues: [queue('q'), queue('a'), queue('b')], parameters: [shovel('b')] },
      scope,
    );
    const edge = g.topology.edges.find((e) => e.kind === 'shovel');
    expect(edge?.target).toBe(queueId('shop', 'b'));
    expect(g.marks[edge!.id]?.fields).toEqual(['to']);
    expect(JSON.stringify(g)).not.toContain('secret');
  });

  it('refuses a vhost on one side only', () => {
    expect(() => compareGraph({}, {}, { sourceVhost: 'shop' })).toThrow(/both sides/);
  });
});
