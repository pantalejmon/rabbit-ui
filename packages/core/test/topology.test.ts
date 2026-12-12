import { describe, expect, it } from 'vitest';
import {
  applyViewFilter,
  neighborhood,
  neighborhoodSizes,
  readableDepth,
} from '../src/topology/graph.logic.js';
import { buildTopology, extractStats, structureKey } from '../src/topology/build.logic.js';
import { collapseGroups, suggestGroups } from '../src/topology/grouping.logic.js';
import { exchangeId, parseNodeId, queueId } from '../src/topology/model.logic.js';
import { matchPolicy, mergePolicyDefinitions } from '../src/policies/matching.logic.js';
import { fixture } from './topology.fixture.js';
import { mergeShovels } from '../src/shovels/list.logic.js';
import type { FederationLink } from '../src/management/resources.dto.js';
import type { TopologyEdge } from '../src/topology/model.dto.js';

const shopTopology = buildTopology({ vhost: 'shop', ...fixture });
const edge = (kind: string, source: string, target: string) =>
  shopTopology.edges.find(
    (topologyEdge) =>
      topologyEdge.kind === kind &&
      topologyEdge.source === source &&
      topologyEdge.target === target,
  );

describe('node ids', () => {
  it('round-trips awkward names', () => {
    const id = queueId('/', 'a/b c:%');
    expect(parseNodeId(id)).toEqual({ kind: 'queue', vhost: '/', name: 'a/b c:%' });
    expect(parseNodeId(exchangeId('shop', ''))).toEqual({
      kind: 'exchange',
      vhost: 'shop',
      name: '',
    });
  });
});

describe('buildTopology', () => {
  it('creates nodes with resolved queue types', () => {
    expect(
      shopTopology.nodes.find((node) => node.id === queueId('shop', 'orders.created')),
    ).toMatchObject({
      type: 'quorum',
      builtin: false,
    });
    expect(
      shopTopology.nodes.find((node) => node.id === exchangeId('shop', 'amq.topic'))?.builtin,
    ).toBe(true);
  });

  it('includes exchange-to-exchange bindings and marks default-exchange bindings implicit', () => {
    expect(
      edge('binding', exchangeId('shop', 'orders'), exchangeId('shop', 'audit')),
    ).toMatchObject({
      routingKey: '#',
    });
    expect(
      edge('binding', exchangeId('shop', ''), queueId('shop', 'orders.created'))?.implicit,
    ).toBe(true);
  });

  it('adds dead-letter edges from arguments and policies', () => {
    expect(
      edge('dead-letter', queueId('shop', 'orders.created'), exchangeId('shop', 'orders.dlx'))
        ?.origin,
    ).toBe('argument');
    expect(
      edge('dead-letter', queueId('shop', 'payments.refunds'), exchangeId('shop', 'orders.dlx'))
        ?.origin,
    ).toBe('policy');
  });

  it('adds alternate-exchange edges from arguments and policies', () => {
    expect(
      edge('alternate', exchangeId('shop', 'orders'), exchangeId('shop', 'orders.unrouted'))
        ?.origin,
    ).toBe('argument');
    expect(
      edge('alternate', exchangeId('shop', 'payments'), exchangeId('shop', 'orders.unrouted'))
        ?.origin,
    ).toBe('policy');
  });

  it('creates a placeholder and a warning for missing dead-letter targets', () => {
    expect(shopTopology.nodes.find((node) => node.id === exchangeId('shop', 'gone'))).toMatchObject(
      {
        missing: true,
      },
    );
    expect(shopTopology.warnings).toContainEqual(
      expect.objectContaining({ code: 'missing-target' }),
    );
  });

  it('resolves policies locally when the broker does not report them', () => {
    const local = buildTopology({
      vhost: 'shop',
      exchanges: fixture.exchanges.map(({ policy: _policy, ...exchange }) => exchange),
      queues: fixture.queues.map(
        ({ policy: _policy, effective_policy_definition: _effective, ...queue }) => queue,
      ),
      bindings: fixture.bindings,
      policies: fixture.policies,
    });
    const refunds = local.nodes.find((node) => node.id === queueId('shop', 'payments.incoming'))!;
    expect(refunds).toMatchObject({
      policy: 'payments-dlx',
      effectivePolicy: { 'dead-letter-exchange': 'orders.dlx' },
    });
  });

  it('separates structure from stats', () => {
    const changed = buildTopology({
      vhost: 'shop',
      ...fixture,
      queues: fixture.queues.map((queue) => ({ ...queue, messages: (queue.messages ?? 0) + 5 })),
    });
    expect(structureKey(changed)).toBe(structureKey(shopTopology));
    expect(extractStats(changed)[queueId('shop', 'orders.created')]?.messages).toBe(8);
  });
});

describe('policies', () => {
  const policy = (name: string, pattern: string, priority: number, applyTo = 'all') => ({
    vhost: 'v',
    name,
    pattern,
    priority,
    'apply-to': applyTo,
    definition: {},
  });
  it('picks the highest priority and reports ties', () => {
    expect(
      matchPolicy({ kind: 'queue', name: 'a.b' }, [
        policy('low', '^a', 0),
        policy('high', '^a\\.', 5),
      ])?.policy.name,
    ).toBe('high');
    expect(
      matchPolicy({ kind: 'queue', name: 'a' }, [policy('x', 'a', 1), policy('y', 'a', 1)])
        ?.tiedWith,
    ).toHaveLength(1);
  });
  it('respects apply-to and queue types', () => {
    expect(
      matchPolicy({ kind: 'exchange', name: 'a' }, [policy('q', 'a', 0, 'queues')]),
    ).toBeUndefined();
    expect(
      matchPolicy({ kind: 'queue', name: 'a', queueType: 'stream' }, [
        policy('s', 'a', 0, 'streams'),
      ]),
    ).toBeDefined();
    expect(
      matchPolicy({ kind: 'queue', name: 'a', queueType: 'quorum' }, [
        policy('c', 'a', 0, 'classic_queues'),
      ]),
    ).toBeUndefined();
  });
  it('operator policy caps numeric limits', () => {
    expect(mergePolicyDefinitions({ 'max-length': 500, x: 1 }, { 'max-length': 100 })).toEqual({
      'max-length': 100,
      x: 1,
    });
    expect(mergePolicyDefinitions({ 'max-length': 50 }, { 'max-length': 100 })).toEqual({
      'max-length': 50,
    });
  });
});

describe('graph helpers', () => {
  it('finds neighbourhoods by direction', () => {
    const down = neighborhood(shopTopology, [exchangeId('shop', 'orders')], 1, 'downstream');
    expect(down).toEqual(
      new Set([
        exchangeId('shop', 'orders'),
        queueId('shop', 'orders.created'),
        queueId('shop', 'orders.shipped'),
        exchangeId('shop', 'audit'),
        exchangeId('shop', 'orders.unrouted'),
      ]),
    );
    const up2 = neighborhood(shopTopology, [queueId('shop', 'orders.dlq')], 2, 'upstream');
    expect(up2.has(queueId('shop', 'orders.created'))).toBe(true); // via orders.dlx dead-lettering
  });

  it('hides the default exchange and unused amq.* by default', () => {
    const topology = applyViewFilter(shopTopology, {});
    expect(topology.nodes.some((node) => node.name === '' || node.name === 'amq.topic')).toBe(
      false,
    );
    expect(topology.edges.some((topologyEdge) => topologyEdge.implicit)).toBe(false);
  });

  it('shows a kept node whatever hides it – an amq.* exchange, the default one with its bindings', () => {
    const amq = applyViewFilter(shopTopology, { keep: [exchangeId('shop', 'amq.topic')] });
    expect(amq.nodes.map((node) => node.name)).toContain('amq.topic');
    const def = applyViewFilter(shopTopology, { keep: [exchangeId('shop', '')] });
    expect(def.nodes.some((node) => node.name === '')).toBe(true);
    expect(def.edges.some((topologyEdge) => topologyEdge.implicit)).toBe(true);
  });

  it('search keeps matches and their direct neighbours', () => {
    const topology = applyViewFilter(shopTopology, { search: 'refunds' });
    expect(topology.nodes.map((node) => node.name).sort()).toEqual([
      'orders.dlx',
      'payments',
      'payments.refunds',
    ]);
    expect(
      applyViewFilter(shopTopology, { search: '/^notif.*sms$/' }).nodes.map((node) => node.name),
    ).toContain('notifications.sms');
  });

  it('suggests and collapses prefix groups', () => {
    const groups = suggestGroups(shopTopology);
    const orders = groups.find((group) => group.prefix === 'orders.' && group.kind === 'queue')!;
    expect(orders.memberIds).toHaveLength(4);
    const topology = collapseGroups(shopTopology, [orders]);
    const agg = topology.nodes.find((node) => node.id === orders.id)!;
    expect(agg).toMatchObject({ name: 'orders.*', stats: { messages: 3 } });
    // orders → (created, shipped) collapse into one edge to the group
    expect(
      topology.edges.filter(
        (topologyEdge) =>
          topologyEdge.source === exchangeId('shop', 'orders') && topologyEdge.target === orders.id,
      ),
    ).toHaveLength(1);
    expect(topology.nodes.some((node) => node.id === queueId('shop', 'orders.created'))).toBe(
      false,
    );
  });
});

describe('shovel edges', () => {
  const rows = mergeShovels(
    [
      {
        name: 'outbox',
        vhost: 'shop',
        value: {
          'src-uri': 'amqp:///shop',
          'src-queue': 'orders.shipped',
          'dest-uri': 'amqp://u:p@rabbit-b:5672/archive',
          'dest-exchange': 'archive',
        },
      },
      {
        name: 'other-vhost',
        vhost: '/',
        value: { 'src-uri': 'amqp://', 'src-queue': 'x', 'dest-uri': 'amqp://', 'dest-queue': 'y' },
      },
      {
        name: 'into-shop',
        vhost: '/',
        value: {
          'src-uri': 'amqp://',
          'src-queue': 'x',
          'dest-uri': 'amqp:///shop',
          'dest-queue': 'new.q',
        },
      },
    ],
    [{ name: 'outbox', vhost: 'shop', type: 'dynamic', state: 'running' }],
  );
  const ts = buildTopology({ vhost: 'shop', ...fixture, shovels: rows });
  const shovelEdges = ts.edges.filter((topologyEdge) => topologyEdge.kind === 'shovel');

  it('links local queues to remote endpoints', () => {
    const topologyEdge = shovelEdges.find((shovelEdge) => shovelEdge.shovel?.name === 'outbox')!;
    expect(topologyEdge.source).toBe(queueId('shop', 'orders.shipped'));
    expect(ts.nodes.find((node) => node.id === topologyEdge.target)).toMatchObject({
      kind: 'remote',
      name: 'archive',
      remote: { host: 'rabbit-b:5672', vhost: 'archive', object: 'exchange' },
    });
    expect(topologyEdge.shovel?.state).toBe('running');
  });

  it('ignores shovels that do not touch the vhost and marks undeclared targets', () => {
    expect(shovelEdges.map((shovelEdge) => shovelEdge.shovel?.name).sort()).toEqual([
      'into-shop',
      'outbox',
    ]);
    const into = shovelEdges.find((shovelEdge) => shovelEdge.shovel?.name === 'into-shop')!;
    expect(ts.nodes.find((node) => node.id === into.source)?.remote?.host).toBe('this broker');
    expect(ts.nodes.find((node) => node.id === into.target)?.remote?.note).toBe('not declared yet');
  });
});

describe('federation edges', () => {
  const link = (extra: Partial<FederationLink>): FederationLink => ({
    id: 'abc',
    node: 'rabbit@a',
    vhost: 'shop',
    upstream: 'from-eu',
    type: 'exchange',
    exchange: 'orders',
    upstream_exchange: 'orders',
    status: 'running',
    uri: 'amqp://eu.example.com:5671/sales',
    ...extra,
  });
  const build = (links: FederationLink[]) =>
    buildTopology({ vhost: 'shop', ...fixture, federationLinks: links });

  it('draws an edge from the upstream exchange on the remote broker to the local one', () => {
    const tf = build([link({ upstream_exchange: 'orders.eu' })]);
    const federationEdge = tf.edges.find((topologyEdge) => topologyEdge.kind === 'federation')!;
    expect(federationEdge).toMatchObject({
      target: exchangeId('shop', 'orders'),
      federation: { upstream: 'from-eu', status: 'running' },
    });
    expect(tf.nodes.find((node) => node.id === federationEdge.source)).toMatchObject({
      kind: 'remote',
      name: 'orders.eu',
      remote: {
        host: 'eu.example.com:5671',
        vhost: 'sales',
        object: 'exchange',
        via: 'federation',
      },
    });
  });

  it('draws queue links into the local queue and carries the error of a failing link', () => {
    const tf = build([
      link({
        type: 'queue',
        exchange: undefined,
        upstream_exchange: undefined,
        queue: 'orders.dlq',
        upstream_queue: 'orders.dlq',
        status: 'error',
        error: 'unknown_host',
      }),
    ]);
    const federationEdge = tf.edges.find((topologyEdge) => topologyEdge.kind === 'federation')!;
    expect(federationEdge.target).toBe(queueId('shop', 'orders.dlq'));
    expect(tf.nodes.find((node) => node.id === federationEdge.source)?.remote?.object).toBe(
      'queue',
    );
    expect(federationEdge.federation).toEqual({
      upstream: 'from-eu',
      status: 'error',
      error: 'unknown_host',
    });
  });

  it('links two local objects when the upstream points into the same vhost', () => {
    const tf = build([link({ upstream_exchange: 'payments', uri: 'amqp:///shop' })]);
    expect(tf.edges.find((topologyEdge) => topologyEdge.kind === 'federation')).toMatchObject({
      source: exchangeId('shop', 'payments'),
      target: exchangeId('shop', 'orders'),
    });
  });

  it('marks a remote object reached by a shovel and a federation link as both', () => {
    const shovelled = mergeShovels(
      [
        {
          name: 'to-eu',
          vhost: 'shop',
          value: {
            'src-uri': 'amqp:///shop',
            'src-queue': 'orders.shipped',
            'dest-uri': 'amqp://eu.example.com:5671/sales',
            'dest-exchange': 'orders',
          },
        },
      ],
      undefined,
    );
    const tf = buildTopology({
      vhost: 'shop',
      ...fixture,
      shovels: shovelled,
      federationLinks: [link({})],
    });
    const remotes = tf.nodes.filter((node) => node.kind === 'remote');
    expect(remotes.map((remote) => remote.remote?.via)).toEqual(['both']);
  });

  it('ignores links of other vhosts and of objects not in the graph', () => {
    const tf = build([link({ vhost: '/' }), link({ id: 'gone', exchange: 'deleted' })]);
    expect(tf.edges.filter((topologyEdge) => topologyEdge.kind === 'federation')).toEqual([]);
  });

  it('shares one remote node between links from the same upstream object', () => {
    const tf = build([link({}), link({ id: 'def', node: 'rabbit@b' })]);
    const sources = tf.edges
      .filter((topologyEdge) => topologyEdge.kind === 'federation')
      .map((topologyEdge) => topologyEdge.source);
    expect(sources).toHaveLength(2);
    expect(new Set(sources).size).toBe(1);
  });
});

describe('focus depth', () => {
  // a fan-out: one exchange to 50 queues, one of which dead-letters to a DLX and its queue
  const edges = [
    ...Array.from({ length: 50 }, (_, index) => ({ source: 'x', target: `q${index}` })),
    { source: 'q0', target: 'dlx' },
    { source: 'dlx', target: 'dlq' },
  ] as TopologyEdge[];

  it('counts the nodes each depth shows', () => {
    expect(neighborhoodSizes({ edges }, 'q0', 3)).toEqual([3, 53, 53]);
  });

  it('steps down to the deepest readable focus, at least one hop', () => {
    expect(readableDepth([3, 53, 53], 2)).toBe(1);
    expect(readableDepth([3, 5, 9], 2)).toBe(2);
    expect(readableDepth([3, 5, 9], 3)).toBe(3);
    expect(readableDepth([60, 90, 99], 3)).toBe(1);
  });
});
