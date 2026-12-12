import { describe, expect, it } from 'vitest';
import { compareGraph } from '../src/definitions/compare-graph.logic.js';
import type { Definitions } from '../src/management/resources.dto.js';
import { exchangeId, queueId } from '../src/topology/model.logic.js';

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

const statusById = (graph: ReturnType<typeof compareGraph>) =>
  Object.fromEntries(Object.entries(graph.marks).map(([id, graphMark]) => [id, graphMark.status]));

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
    const graph = compareGraph(source, target, scope);
    const marks = statusById(graph);
    expect(marks[exchangeId('shop', 'orders')]).toBe('same');
    expect(marks[queueId('shop', 'orders.created')]).toBe('same');
    expect(marks[queueId('shop', 'new')]).toBe('only-source');
    expect(marks[queueId('shop', 'old')]).toBe('only-target');
    expect(marks[queueId('shop', 'ttl')]).toBe('changed');
    expect(graph.marks[queueId('shop', 'ttl')]?.fields).toEqual(['arguments']);

    const binds = graph.topology.edges.filter((edge) => edge.kind === 'binding');
    expect(binds.map((bind) => [bind.target, marks[bind.id]])).toEqual([
      [queueId('shop', 'new'), 'only-source'],
      [queueId('shop', 'old'), 'only-target'],
      [queueId('shop', 'orders.created'), 'same'],
    ]);
  });

  it('draws one node per object, the target version where both have it', () => {
    const graph = compareGraph(
      { queues: [queue('q', 'shop', { 'x-max-length': 1 })] },
      { queues: [queue('q', 'shop', { 'x-max-length': 2 })] },
      scope,
    );
    expect(graph.topology.nodes).toHaveLength(1);
    expect(graph.topology.nodes[0]?.arguments).toEqual({ 'x-max-length': 2 });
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
    const graph = compareGraph(
      { queues: [queue('q')], policies: [policy(1)] },
      { queues: [queue('q')], policies: [policy(2)] },
      scope,
    );
    expect(graph.marks[queueId('shop', 'q')]?.fields).toEqual(['effective policy']);
  });

  it('compares a dead-letter edge to an exchange that exists only in the target', () => {
    const dlq = queue('jobs', 'shop', { 'x-dead-letter-exchange': 'dlx' });
    const graph = compareGraph(
      { queues: [dlq] },
      { queues: [dlq], exchanges: [exchange('dlx')] },
      scope,
    );
    const marks = statusById(graph);
    expect(marks[exchangeId('shop', 'dlx')]).toBe('only-target');
    expect(marks[`d:${queueId('shop', 'jobs')}>${exchangeId('shop', 'dlx')}`]).toBe('same');
    expect(graph.topology.nodes.find((node) => node.name === 'dlx')?.missing).toBeUndefined();
  });

  it('treats a classic queue with and without x-queue-type as the same', () => {
    const graph = compareGraph(
      { queues: [queue('q', 'shop', { 'x-queue-type': 'classic' })] },
      { queues: [queue('q')] },
      scope,
    );
    expect(statusById(graph)[queueId('shop', 'q')]).toBe('same');
  });

  it('draws built-in exchanges only where bindings use them, on both sides alike', () => {
    const graph = compareGraph(
      { queues: [queue('q')], bindings: [binding('amq.topic', 'q')] },
      {
        exchanges: [exchange('amq.topic'), exchange('amq.direct', 'shop', { type: 'direct' })],
        queues: [queue('q')],
        bindings: [binding('amq.topic', 'q'), binding('', 'q', 'shop', 'q')],
      },
      scope,
    );
    expect(graph.topology.nodes.map((node) => node.name).sort()).toEqual(['amq.topic', 'q']);
    expect(Object.values(graph.marks).every((mark) => mark.status === 'same')).toBe(true);
  });

  it('keys header bindings by their arguments, so two on one key do not collide', () => {
    const header = (match: string) => ({
      ...binding('h', 'q', 'shop', ''),
      arguments: { a: match },
    });
    const graph = compareGraph(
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
    const binds = graph.topology.edges.filter((edge) => edge.kind === 'binding');
    expect(binds.map((bind) => graph.marks[bind.id]?.status)).toEqual(['same', 'only-source']);
  });

  it('moves the source into the target vhost', () => {
    const graph = compareGraph(
      { queues: [queue('q', 'shop'), queue('other', 'elsewhere')] },
      { queues: [queue('q', 'staging')] },
      { sourceVhost: 'shop', targetVhost: 'staging' },
    );
    expect(statusById(graph)).toEqual({ [queueId('staging', 'q')]: 'same' });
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
    const graph = compareGraph(
      { queues: [queue('q'), queue('a'), queue('b')], parameters: [shovel('a')] },
      { queues: [queue('q'), queue('a'), queue('b')], parameters: [shovel('b')] },
      scope,
    );
    const edge = graph.topology.edges.find((edge) => edge.kind === 'shovel');
    expect(edge?.target).toBe(queueId('shop', 'b'));
    expect(graph.marks[edge!.id]?.fields).toEqual(['to']);
    expect(JSON.stringify(graph)).not.toContain('secret');
  });

  it('refuses a vhost on one side only', () => {
    expect(() => compareGraph({}, {}, { sourceVhost: 'shop' })).toThrow(/both sides/);
  });
});
