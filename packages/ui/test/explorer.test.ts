import { describe, expect, it } from 'vitest';
import { exchangeId, queueId } from '@rabbit-ui/core/topology/model.logic';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { explorerKeyAction } from '../src/modules/topology/explorer/explorer-keys.logic';
import { explorerRows } from '../src/modules/topology/explorer/explorer-rows.logic';
import { focusHref, focusNodeId } from '../src/modules/topology/useFocusParam';
import type { ExplorerState } from '../src/modules/topology/explorer/explorer-rows.dto';

const VHOST = 'shop';

function node(kind: 'exchange' | 'queue', name: string, builtin = false): TopologyNode {
  return {
    id: kind === 'exchange' ? exchangeId(VHOST, name) : queueId(VHOST, name),
    kind,
    vhost: VHOST,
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
  vhost: VHOST,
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
      source: exchangeId(VHOST, 'orders'),
      target: queueId(VHOST, 'orders.created'),
      routingKey: 'order.created',
    },
  ],
  warnings: [],
  generatedAt: '2026-12-03T00:00:00Z',
};

const state = (patch: Partial<ExplorerState> = {}): ExplorerState => ({
  open: { queues: true, exchanges: true },
  filter: '',
  ...patch,
});

const rows = (explorerState: ExplorerState = state()) => explorerRows(topology, explorerState);
const keys = (explorerState: ExplorerState) =>
  rows(explorerState).map((explorerRow) => explorerRow.key);

describe('explorerRows', () => {
  it('lists queues, then exchanges, by name with built-in exchanges last and missing ones left out', () => {
    expect(keys(state())).toEqual([
      'queues',
      queueId(VHOST, 'audit'),
      queueId(VHOST, 'orders.created'),
      'exchanges',
      exchangeId(VHOST, 'orders'),
      exchangeId(VHOST, ''),
      exchangeId(VHOST, 'amq.topic'),
    ]);
  });

  it('counts the objects of a closed section without listing them', () => {
    const shownRows = rows(state({ open: { queues: false, exchanges: true } }));
    expect(shownRows[0]).toMatchObject({
      type: 'section',
      section: 'queues',
      count: 2,
      open: false,
    });
    expect(shownRows[1]).toMatchObject({ type: 'section', section: 'exchanges' });
  });

  it('filters by name, ignoring case, and counts what matches', () => {
    expect(keys(state({ filter: '  ORDERS ' }))).toEqual([
      'queues',
      queueId(VHOST, 'orders.created'),
      'exchanges',
      exchangeId(VHOST, 'orders'),
    ]);
    expect(rows(state({ filter: 'nothing' })).map((explorerRow) => explorerRow.type)).toEqual([
      'section',
      'section',
    ]);
  });
});

describe('explorerKeyAction', () => {
  const all = rows();
  const action = (key: string, active?: string) => explorerKeyAction(all, active, key);

  it('moves down and up, and starts at the first row', () => {
    expect(action('ArrowDown')).toEqual({ type: 'move', key: 'queues' });
    expect(action('ArrowDown', 'queues')).toEqual({ type: 'move', key: queueId(VHOST, 'audit') });
    expect(action('ArrowUp', queueId(VHOST, 'audit'))).toEqual({ type: 'move', key: 'queues' });
    expect(action('ArrowUp')).toBeUndefined();
  });

  it('opens an object on the graph with Enter', () => {
    expect(action('Enter', exchangeId(VHOST, 'orders'))).toMatchObject({
      type: 'open',
      node: { id: exchangeId(VHOST, 'orders') },
    });
  });

  it('opens and closes sections, and goes from an object to its section', () => {
    expect(action('Enter', 'queues')).toEqual({ type: 'toggle-section', section: 'queues' });
    expect(action('ArrowLeft', 'queues')).toEqual({ type: 'toggle-section', section: 'queues' });
    expect(action('ArrowRight', 'queues')).toEqual({ type: 'move', key: queueId(VHOST, 'audit') });
    expect(action('ArrowLeft', exchangeId(VHOST, 'orders'))).toEqual({
      type: 'move',
      key: 'exchanges',
    });
    const closed = explorerRows(topology, state({ open: { queues: false, exchanges: false } }));
    expect(explorerKeyAction(closed, 'queues', 'ArrowRight')).toEqual({
      type: 'toggle-section',
      section: 'queues',
    });
  });

  it('jumps to the first and last row with Home and End', () => {
    expect(action('Home', exchangeId(VHOST, 'orders'))).toEqual({ type: 'move', key: 'queues' });
    expect(action('End', 'queues')).toEqual({ type: 'move', key: exchangeId(VHOST, 'amq.topic') });
  });
});

describe('focus links', () => {
  it('survive the default vhost, whose node ids hold %2F', () => {
    const href = focusHref('c', '/', 'queue', 'orders.created');
    // wouter decodes the query string once more before parsing it
    const search = decodeURI(href.slice(href.indexOf('?') + 1));
    const value = new URLSearchParams(search).get('focus')!;
    expect(focusNodeId(value, '/')).toBe(queueId('/', 'orders.created'));
  });

  it('name exchanges too, the default one included, and nothing else', () => {
    expect(focusNodeId('exchange:', 'v')).toBe(exchangeId('v', ''));
    expect(focusNodeId('exchange:a:b', 'v')).toBe(exchangeId('v', 'a:b'));
    expect(focusNodeId('client:x', 'v')).toBeUndefined();
    expect(focusNodeId('q:%2F/x', 'v')).toBeUndefined();
  });
});

describe('explorer before the topology loads', () => {
  it('shows no count rather than 0', () => {
    expect(explorerRows(undefined, state())[0]).toMatchObject({
      type: 'section',
      section: 'queues',
      count: undefined,
    });
  });

  it('lists names in natural order', () => {
    const numbered: Topology = {
      vhost: VHOST,
      nodes: ['q10', 'q2', 'Q1'].map((name) => node('queue', name)),
      edges: [],
      warnings: [],
      generatedAt: '',
    };
    const names = explorerRows(
      numbered,
      state({ open: { queues: true, exchanges: false } }),
    ).flatMap((explorerRow) => (explorerRow.type === 'item' ? [explorerRow.node.name] : []));
    expect(names).toEqual(['Q1', 'q2', 'q10']);
  });
});
