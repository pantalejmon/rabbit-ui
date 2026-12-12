import { describe, expect, it } from 'vitest';
import {
  applyViewFilter,
  neighborhood,
  neighborhoodSizes,
  readableDepth,
} from '../src/topology/graph.js';
import { buildTopology, extractStats, structureKey } from '../src/topology/build.js';
import { collapseGroups, suggestGroups } from '../src/topology/grouping.js';
import {
  exchangeId as X,
  parseNodeId,
  queueId as Q,
  type TopologyEdge,
} from '../src/topology/model.js';
import { matchPolicy, mergePolicyDefinitions } from '../src/policies/matching.js';
import { fixture } from './topology.fixture.js';
import { mergeShovels } from '../src/shovels/list.js';
import type { FederationLink } from '../src/management/resources.js';

const t = buildTopology({ vhost: 'shop', ...fixture });
const edge = (kind: string, source: string, target: string) =>
  t.edges.find((e) => e.kind === kind && e.source === source && e.target === target);

describe('node ids', () => {
  it('round-trips awkward names', () => {
    const id = Q('/', 'a/b c:%');
    expect(parseNodeId(id)).toEqual({ kind: 'queue', vhost: '/', name: 'a/b c:%' });
    expect(parseNodeId(X('shop', ''))).toEqual({ kind: 'exchange', vhost: 'shop', name: '' });
  });
});

describe('buildTopology', () => {
  it('creates nodes with resolved queue types', () => {
    expect(t.nodes.find((n) => n.id === Q('shop', 'orders.created'))).toMatchObject({
      type: 'quorum',
      builtin: false,
    });
    expect(t.nodes.find((n) => n.id === X('shop', 'amq.topic'))?.builtin).toBe(true);
  });

  it('includes exchange-to-exchange bindings and marks default-exchange bindings implicit', () => {
    expect(edge('binding', X('shop', 'orders'), X('shop', 'audit'))).toMatchObject({
      routingKey: '#',
    });
    expect(edge('binding', X('shop', ''), Q('shop', 'orders.created'))?.implicit).toBe(true);
  });

  it('adds dead-letter edges from arguments and policies', () => {
    expect(edge('dead-letter', Q('shop', 'orders.created'), X('shop', 'orders.dlx'))?.origin).toBe(
      'argument',
    );
    expect(
      edge('dead-letter', Q('shop', 'payments.refunds'), X('shop', 'orders.dlx'))?.origin,
    ).toBe('policy');
  });

  it('adds alternate-exchange edges from arguments and policies', () => {
    expect(edge('alternate', X('shop', 'orders'), X('shop', 'orders.unrouted'))?.origin).toBe(
      'argument',
    );
    expect(edge('alternate', X('shop', 'payments'), X('shop', 'orders.unrouted'))?.origin).toBe(
      'policy',
    );
  });

  it('creates a placeholder and a warning for missing dead-letter targets', () => {
    expect(t.nodes.find((n) => n.id === X('shop', 'gone'))).toMatchObject({ missing: true });
    expect(t.warnings).toContainEqual(expect.objectContaining({ code: 'missing-target' }));
  });

  it('resolves policies locally when the broker does not report them', () => {
    const local = buildTopology({
      vhost: 'shop',
      exchanges: fixture.exchanges.map(({ policy: _p, ...x }) => x),
      queues: fixture.queues.map(({ policy: _p, effective_policy_definition: _e, ...q }) => q),
      bindings: fixture.bindings,
      policies: fixture.policies,
    });
    const refunds = local.nodes.find((n) => n.id === Q('shop', 'payments.incoming'))!;
    expect(refunds).toMatchObject({
      policy: 'payments-dlx',
      effectivePolicy: { 'dead-letter-exchange': 'orders.dlx' },
    });
  });

  it('separates structure from stats', () => {
    const changed = buildTopology({
      vhost: 'shop',
      ...fixture,
      queues: fixture.queues.map((q) => ({ ...q, messages: (q.messages ?? 0) + 5 })),
    });
    expect(structureKey(changed)).toBe(structureKey(t));
    expect(extractStats(changed)[Q('shop', 'orders.created')]?.messages).toBe(8);
  });
});

describe('policies', () => {
  const p = (name: string, pattern: string, priority: number, applyTo = 'all') => ({
    vhost: 'v',
    name,
    pattern,
    priority,
    'apply-to': applyTo,
    definition: {},
  });
  it('picks the highest priority and reports ties', () => {
    expect(
      matchPolicy({ kind: 'queue', name: 'a.b' }, [p('low', '^a', 0), p('high', '^a\\.', 5)])
        ?.policy.name,
    ).toBe('high');
    expect(
      matchPolicy({ kind: 'queue', name: 'a' }, [p('x', 'a', 1), p('y', 'a', 1)])?.tiedWith,
    ).toHaveLength(1);
  });
  it('respects apply-to and queue types', () => {
    expect(
      matchPolicy({ kind: 'exchange', name: 'a' }, [p('q', 'a', 0, 'queues')]),
    ).toBeUndefined();
    expect(
      matchPolicy({ kind: 'queue', name: 'a', queueType: 'stream' }, [p('s', 'a', 0, 'streams')]),
    ).toBeDefined();
    expect(
      matchPolicy({ kind: 'queue', name: 'a', queueType: 'quorum' }, [
        p('c', 'a', 0, 'classic_queues'),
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
    const down = neighborhood(t, [X('shop', 'orders')], 1, 'downstream');
    expect(down).toEqual(
      new Set([
        X('shop', 'orders'),
        Q('shop', 'orders.created'),
        Q('shop', 'orders.shipped'),
        X('shop', 'audit'),
        X('shop', 'orders.unrouted'),
      ]),
    );
    const up2 = neighborhood(t, [Q('shop', 'orders.dlq')], 2, 'upstream');
    expect(up2.has(Q('shop', 'orders.created'))).toBe(true); // via orders.dlx dead-lettering
  });

  it('hides the default exchange and unused amq.* by default', () => {
    const v = applyViewFilter(t, {});
    expect(v.nodes.some((n) => n.name === '' || n.name === 'amq.topic')).toBe(false);
    expect(v.edges.some((e) => e.implicit)).toBe(false);
  });

  it('shows a kept node whatever hides it – an amq.* exchange, the default one with its bindings', () => {
    const amq = applyViewFilter(t, { keep: [X('shop', 'amq.topic')] });
    expect(amq.nodes.map((n) => n.name)).toContain('amq.topic');
    const def = applyViewFilter(t, { keep: [X('shop', '')] });
    expect(def.nodes.some((n) => n.name === '')).toBe(true);
    expect(def.edges.some((e) => e.implicit)).toBe(true);
  });

  it('search keeps matches and their direct neighbours', () => {
    const v = applyViewFilter(t, { search: 'refunds' });
    expect(v.nodes.map((n) => n.name).sort()).toEqual([
      'orders.dlx',
      'payments',
      'payments.refunds',
    ]);
    expect(applyViewFilter(t, { search: '/^notif.*sms$/' }).nodes.map((n) => n.name)).toContain(
      'notifications.sms',
    );
  });

  it('suggests and collapses prefix groups', () => {
    const groups = suggestGroups(t);
    const orders = groups.find((g) => g.prefix === 'orders.' && g.kind === 'queue')!;
    expect(orders.memberIds).toHaveLength(4);
    const c = collapseGroups(t, [orders]);
    const agg = c.nodes.find((n) => n.id === orders.id)!;
    expect(agg).toMatchObject({ name: 'orders.*', stats: { messages: 3 } });
    // orders → (created, shipped) collapse into one edge to the group
    expect(
      c.edges.filter((e) => e.source === X('shop', 'orders') && e.target === orders.id),
    ).toHaveLength(1);
    expect(c.nodes.some((n) => n.id === Q('shop', 'orders.created'))).toBe(false);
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
  const shovelEdges = ts.edges.filter((e) => e.kind === 'shovel');

  it('links local queues to remote endpoints', () => {
    const e = shovelEdges.find((x) => x.shovel?.name === 'outbox')!;
    expect(e.source).toBe(Q('shop', 'orders.shipped'));
    expect(ts.nodes.find((n) => n.id === e.target)).toMatchObject({
      kind: 'remote',
      name: 'archive',
      remote: { host: 'rabbit-b:5672', vhost: 'archive', object: 'exchange' },
    });
    expect(e.shovel?.state).toBe('running');
  });

  it('ignores shovels that do not touch the vhost and marks undeclared targets', () => {
    expect(shovelEdges.map((x) => x.shovel?.name).sort()).toEqual(['into-shop', 'outbox']);
    const into = shovelEdges.find((x) => x.shovel?.name === 'into-shop')!;
    expect(ts.nodes.find((n) => n.id === into.source)?.remote?.host).toBe('this broker');
    expect(ts.nodes.find((n) => n.id === into.target)?.remote?.note).toBe('not declared yet');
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
    const e = tf.edges.find((x) => x.kind === 'federation')!;
    expect(e).toMatchObject({
      target: X('shop', 'orders'),
      federation: { upstream: 'from-eu', status: 'running' },
    });
    expect(tf.nodes.find((n) => n.id === e.source)).toMatchObject({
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
    const e = tf.edges.find((x) => x.kind === 'federation')!;
    expect(e.target).toBe(Q('shop', 'orders.dlq'));
    expect(tf.nodes.find((n) => n.id === e.source)?.remote?.object).toBe('queue');
    expect(e.federation).toEqual({ upstream: 'from-eu', status: 'error', error: 'unknown_host' });
  });

  it('links two local objects when the upstream points into the same vhost', () => {
    const tf = build([link({ upstream_exchange: 'payments', uri: 'amqp:///shop' })]);
    expect(tf.edges.find((x) => x.kind === 'federation')).toMatchObject({
      source: X('shop', 'payments'),
      target: X('shop', 'orders'),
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
    const remotes = tf.nodes.filter((n) => n.kind === 'remote');
    expect(remotes.map((n) => n.remote?.via)).toEqual(['both']);
  });

  it('ignores links of other vhosts and of objects not in the graph', () => {
    const tf = build([link({ vhost: '/' }), link({ id: 'gone', exchange: 'deleted' })]);
    expect(tf.edges.filter((x) => x.kind === 'federation')).toEqual([]);
  });

  it('shares one remote node between links from the same upstream object', () => {
    const tf = build([link({}), link({ id: 'def', node: 'rabbit@b' })]);
    const sources = tf.edges.filter((x) => x.kind === 'federation').map((x) => x.source);
    expect(sources).toHaveLength(2);
    expect(new Set(sources).size).toBe(1);
  });
});

describe('focus depth', () => {
  // a fan-out: one exchange to 50 queues, one of which dead-letters to a DLX and its queue
  const edges = [
    ...Array.from({ length: 50 }, (_, i) => ({ source: 'x', target: `q${i}` })),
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
