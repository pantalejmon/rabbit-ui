import { describe, expect, it } from 'vitest';
import {
  exchangeId,
  queueId,
  type Topology,
  type TopologyEdge,
  type TopologyNode,
} from '../src/topology/model.js';
import { neighbours } from '../src/topology/neighbours.js';

const V = 'shop';
const X = (name: string) => exchangeId(V, name);
const Q = (name: string) => queueId(V, name);

function node(kind: 'exchange' | 'queue', name: string, type: string): TopologyNode {
  return {
    id: kind === 'exchange' ? X(name) : Q(name),
    kind,
    vhost: V,
    name,
    type,
    durable: true,
    autoDelete: false,
    arguments: {},
    effectivePolicy: {},
    builtin: name === '' || name.startsWith('amq.'),
  };
}

const bind = (source: string, target: string, routingKey: string): TopologyEdge => ({
  id: `b:${source}>${target}:${routingKey}`,
  kind: 'binding',
  source,
  target,
  routingKey,
});

const deadLetter = (queue: string, exchange: string, routingKey?: string): TopologyEdge => ({
  id: `d:${queue}>${exchange}`,
  kind: 'dead-letter',
  source: queue,
  target: exchange,
  ...(routingKey !== undefined ? { routingKey } : {}),
});

/**
 * orders (topic) → orders.created, orders.audit; orders.created dead-letters to dlx (direct)
 * with key "created", which binds retry.created ("created") and retry.other ("other").
 */
const topology: Pick<Topology, 'nodes' | 'edges'> = {
  nodes: [
    node('exchange', '', 'direct'),
    node('exchange', 'orders', 'topic'),
    node('exchange', 'unrouted', 'fanout'),
    node('exchange', 'dlx', 'direct'),
    node('queue', 'orders.created', 'quorum'),
    node('queue', 'orders.audit', 'classic'),
    node('queue', 'retry.created', 'classic'),
    node('queue', 'retry.other', 'classic'),
  ],
  edges: [
    bind(X('orders'), Q('orders.created'), 'order.created'),
    bind(X('orders'), Q('orders.audit'), '#'),
    { ...bind(X(''), Q('orders.created'), 'orders.created'), implicit: true },
    { id: 'a', kind: 'alternate', source: X('orders'), target: X('unrouted') },
    deadLetter(Q('orders.created'), X('dlx'), 'created'),
    bind(X('dlx'), Q('retry.created'), 'created'),
    bind(X('dlx'), Q('retry.other'), 'other'),
    {
      id: 's',
      kind: 'shovel',
      source: Q('orders.audit'),
      target: 'r:archive/%2F/queue/audit',
      shovel: { name: 'to-archive', vhost: V, state: 'running', type: 'dynamic' },
    },
  ],
};

const relations = (id: string) =>
  neighbours(topology, id).map((g) => [g.relation, g.neighbours.map((n) => n.nodeId)]);

describe('neighbours', () => {
  it('lists an exchange: outgoing bindings sorted by name, then its alternate exchange', () => {
    expect(relations(X('orders'))).toEqual([
      ['bindings-out', [Q('orders.audit'), Q('orders.created')]],
      ['alternate', [X('unrouted')]],
    ]);
  });

  it('lists the exchanges that use an exchange as alternate', () => {
    expect(relations(X('unrouted'))).toEqual([['alternate-of', [X('orders')]]]);
  });

  it('lists a queue: bindings in (no implicit default binding) and its dead-letter exchange', () => {
    expect(relations(Q('orders.created'))).toEqual([
      ['bindings-in', [X('orders')]],
      ['dead-letter', [X('dlx')]],
    ]);
  });

  it('lists the queues dead-lettering into a dead-letter exchange', () => {
    expect(relations(X('dlx'))).toEqual([
      ['dead-letter-of', [Q('orders.created')]],
      ['bindings-out', [Q('retry.created'), Q('retry.other')]],
    ]);
  });

  it('finds the queues whose dead letters reach a queue, through the exchange in between', () => {
    const groups = neighbours(topology, Q('retry.created'));
    expect(groups.map((g) => g.relation)).toEqual(['bindings-in', 'dead-lettered-from']);
    expect(groups[1]!.neighbours).toEqual([
      expect.objectContaining({ nodeId: Q('orders.created'), viaId: X('dlx') }),
    ]);
  });

  it('leaves out dead letters a direct exchange cannot route to the queue', () => {
    expect(relations(Q('retry.other'))).toEqual([['bindings-in', [X('dlx')]]]);
  });

  it('counts the original routing key as possibly reaching every bound queue', () => {
    const withOriginalKey = {
      ...topology,
      edges: topology.edges.map((e) =>
        e.kind === 'dead-letter' ? deadLetter(Q('orders.created'), X('dlx')) : e,
      ),
    };
    const groups = neighbours(withOriginalKey, Q('retry.other'));
    expect(groups.map((g) => g.relation)).toEqual(['bindings-in', 'dead-lettered-from']);
  });

  it('matches topic patterns for dead-letter routing keys', () => {
    const topic = {
      nodes: topology.nodes.map((n) => (n.id === X('dlx') ? { ...n, type: 'topic' } : n)),
      edges: [
        deadLetter(Q('orders.created'), X('dlx'), 'retry.created'),
        bind(X('dlx'), Q('retry.created'), 'retry.*'),
        bind(X('dlx'), Q('retry.other'), 'parked.#'),
      ],
    };
    expect(neighbours(topic, Q('retry.created')).map((g) => g.relation)).toContain(
      'dead-lettered-from',
    );
    expect(neighbours(topic, Q('retry.other')).map((g) => g.relation)).toEqual(['bindings-in']);
  });

  it('follows dead letters through the default exchange only when the key names the queue', () => {
    const viaDefault = (routingKey?: string) => ({
      nodes: topology.nodes,
      edges: [
        deadLetter(Q('orders.created'), X(''), routingKey),
        { ...bind(X(''), Q('retry.created'), 'retry.created'), implicit: true },
      ],
    });
    expect(neighbours(viaDefault('retry.created'), Q('retry.created'))).toEqual([
      {
        relation: 'dead-lettered-from',
        neighbours: [expect.objectContaining({ nodeId: Q('orders.created'), viaId: X('') })],
      },
    ]);
    expect(neighbours(viaDefault(), Q('retry.created'))).toEqual([]);
  });

  it('lists shovels leaving a queue', () => {
    expect(relations(Q('orders.audit'))).toEqual([
      ['bindings-in', [X('orders')]],
      ['shovel-out', ['r:archive/%2F/queue/audit']],
    ]);
  });

  it('lists the upstream an exchange is federated from, before what it routes to', () => {
    const federated: Pick<Topology, 'nodes' | 'edges'> = {
      nodes: topology.nodes,
      edges: [
        ...topology.edges,
        {
          id: 'f',
          kind: 'federation',
          source: 'r:eu/sales/exchange/orders',
          target: X('orders'),
          federation: { upstream: 'from-eu', status: 'running' },
        },
      ],
    };
    expect(neighbours(federated, X('orders')).map((g) => g.relation)).toEqual([
      'federated-from',
      'bindings-out',
      'alternate',
    ]);
    expect(neighbours(federated, 'r:eu/sales/exchange/orders')).toMatchObject([
      { relation: 'federated-to', neighbours: [{ nodeId: X('orders') }] },
    ]);
  });

  it('returns nothing for an element without edges or an unknown id', () => {
    expect(
      neighbours({ nodes: [node('queue', 'lonely', 'classic')], edges: [] }, Q('lonely')),
    ).toEqual([]);
    expect(neighbours(topology, Q('nope'))).toEqual([]);
  });
});
