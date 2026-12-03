import { describe, expect, it } from 'vitest';
import {
  exchangeId,
  queueId,
  type Topology,
  type TopologyNode,
} from '@rabbit-ui/core/topology/model';
import { explorerKeyAction } from '../src/modules/topology/explorer/explorer-keys';
import { explorerRows, type ExplorerState } from '../src/modules/topology/explorer/explorer-rows';

const V = 'shop';

function node(kind: 'exchange' | 'queue', name: string, builtin = false): TopologyNode {
  return {
    id: kind === 'exchange' ? exchangeId(V, name) : queueId(V, name),
    kind,
    vhost: V,
    name,
    type: kind === 'exchange' ? 'topic' : 'classic',
    durable: true,
    autoDelete: false,
    arguments: {},
    effectivePolicy: {},
    builtin,
  };
}

const topology: Topology = {
  vhost: V,
  nodes: [
    node('exchange', 'orders'),
    node('exchange', 'amq.topic', true),
    node('exchange', '', true),
    { ...node('exchange', 'gone'), missing: true },
    node('queue', 'orders.created'),
    node('queue', 'audit'),
  ],
  edges: [
    {
      id: 'b1',
      kind: 'binding',
      source: exchangeId(V, 'orders'),
      target: queueId(V, 'orders.created'),
      routingKey: 'order.created',
    },
  ],
  warnings: [],
  generatedAt: '2026-12-03T00:00:00Z',
};

const state = (patch: Partial<ExplorerState> = {}): ExplorerState => ({
  open: { queues: true, exchanges: true },
  expanded: new Set(),
  filter: '',
  ...patch,
});

const keys = (s: ExplorerState) => explorerRows(topology, s).map((r) => r.key);

describe('explorerRows', () => {
  it('lists queues, then exchanges, by name with built-in exchanges last and missing ones left out', () => {
    expect(keys(state())).toEqual([
      'queues',
      queueId(V, 'audit'),
      queueId(V, 'orders.created'),
      'exchanges',
      exchangeId(V, 'orders'),
      exchangeId(V, ''),
      exchangeId(V, 'amq.topic'),
    ]);
  });

  it('counts the objects of a closed section without listing them', () => {
    const rows = explorerRows(topology, state({ open: { queues: false, exchanges: false } }));
    expect(rows).toEqual([
      expect.objectContaining({ type: 'section', section: 'queues', count: 2, open: false }),
      expect.objectContaining({ type: 'section', section: 'exchanges', count: 3, open: false }),
    ]);
  });

  it('filters by name, ignoring case, and counts what matches', () => {
    const rows = explorerRows(topology, state({ filter: ' ORDERS ' }));
    expect(rows.map((r) => r.key)).toEqual([
      'queues',
      queueId(V, 'orders.created'),
      'exchanges',
      exchangeId(V, 'orders'),
    ]);
    expect(rows[0]).toMatchObject({ count: 1 });
  });

  it('shows an expanded object with its details and neighbours grouped by relation', () => {
    const rows = explorerRows(
      topology,
      state({ expanded: new Set([queueId(V, 'orders.created')]) }),
    );
    const at = rows.findIndex((r) => r.key === queueId(V, 'orders.created'));
    expect(rows.slice(at, at + 4).map((r) => r.type)).toEqual([
      'item',
      'details',
      'relation',
      'neighbour',
    ]);
    expect(rows[at + 3]).toMatchObject({ node: { name: 'orders' } });
  });

  it('says so when an expanded object is connected to nothing', () => {
    const rows = explorerRows(topology, state({ expanded: new Set([queueId(V, 'audit')]) }));
    expect(rows.find((r) => r.type === 'empty')).toMatchObject({
      text: 'Not connected to anything',
    });
  });
});

describe('explorerKeyAction', () => {
  const expandedState = state({ expanded: new Set([queueId(V, 'orders.created')]) });
  const rows = explorerRows(topology, expandedState);
  const created = queueId(V, 'orders.created');

  it('moves down and up, skipping relation headings', () => {
    expect(explorerKeyAction(rows, created, 'ArrowDown')).toEqual({
      type: 'move',
      key: `${created}|details`,
    });
    expect(explorerKeyAction(rows, `${created}|details`, 'ArrowDown')).toEqual({
      type: 'move',
      key: `${created}|bindings-in|b1`,
    });
    expect(explorerKeyAction(rows, `${created}|bindings-in|b1`, 'ArrowUp')).toEqual({
      type: 'move',
      key: `${created}|details`,
    });
  });

  it('starts at the first row when nothing is active', () => {
    expect(explorerKeyAction(rows, undefined, 'ArrowDown')).toEqual({
      type: 'move',
      key: 'queues',
    });
    expect(explorerKeyAction(rows, undefined, 'Enter')).toBeUndefined();
  });

  it('expands with Right or Enter and collapses with Left or Enter', () => {
    const audit = queueId(V, 'audit');
    expect(explorerKeyAction(rows, audit, 'ArrowRight')).toEqual({ type: 'expand', nodeId: audit });
    expect(explorerKeyAction(rows, audit, 'Enter')).toEqual({ type: 'expand', nodeId: audit });
    expect(explorerKeyAction(rows, created, 'ArrowLeft')).toEqual({
      type: 'collapse',
      nodeId: created,
    });
    expect(explorerKeyAction(rows, created, 'Enter')).toEqual({
      type: 'collapse',
      nodeId: created,
    });
  });

  it('goes from a child to its object, and from a collapsed object to its section', () => {
    expect(explorerKeyAction(rows, `${created}|bindings-in|b1`, 'ArrowLeft')).toEqual({
      type: 'move',
      key: created,
    });
    expect(explorerKeyAction(rows, queueId(V, 'audit'), 'ArrowLeft')).toEqual({
      type: 'move',
      key: 'queues',
    });
  });

  it('opens and closes sections', () => {
    expect(explorerKeyAction(rows, 'queues', 'ArrowLeft')).toEqual({
      type: 'toggle-section',
      section: 'queues',
    });
    const closed = explorerRows(topology, state({ open: { queues: false, exchanges: true } }));
    expect(explorerKeyAction(closed, 'queues', 'ArrowRight')).toEqual({
      type: 'toggle-section',
      section: 'queues',
    });
  });

  it('opens a neighbour and shows an object on the graph with Enter', () => {
    expect(explorerKeyAction(rows, `${created}|bindings-in|b1`, 'Enter')).toEqual({
      type: 'open-neighbour',
      nodeId: exchangeId(V, 'orders'),
    });
    expect(explorerKeyAction(rows, `${created}|details`, 'Enter')).toEqual({
      type: 'show-on-graph',
      nodeId: created,
    });
  });

  it('jumps to the first and last row with Home and End', () => {
    expect(explorerKeyAction(rows, created, 'Home')).toEqual({ type: 'move', key: 'queues' });
    expect(explorerKeyAction(rows, created, 'End')).toEqual({
      type: 'move',
      key: exchangeId(V, 'amq.topic'),
    });
  });
});
