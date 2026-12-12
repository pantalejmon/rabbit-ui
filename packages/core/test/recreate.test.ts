import { describe, expect, it } from 'vitest';
import type { Binding } from '../src/management/resources.dto.js';
import {
  bindingSpecs,
  exchangeRecreatePlan,
  graphBindings,
  referencesTo,
  queueRecreatePlan,
  recreateTempName,
  stepLabel,
} from '../src/topology/recreate.logic.js';
import type { Topology, TopologyNode } from '../src/topology/model.dto.js';
import type { BindingSpec } from '../src/topology/recreate.dto.js';

const toOrders: BindingSpec = {
  source: 'orders',
  destinationType: 'queue',
  destination: 'billing',
  routingKey: 'order.*',
  arguments: {},
};

describe('recreateTempName', () => {
  it('marks the queue as an edit and stamps the time', () => {
    expect(recreateTempName('billing', new Date('2026-12-04T19:05:07.123Z'))).toBe(
      'billing.rabbit-ui-edit-20261204190507',
    );
  });
});

describe('bindingSpecs', () => {
  it('leaves out the default exchange, which binds every queue implicitly', () => {
    const bindings: Binding[] = [
      {
        source: '',
        vhost: '/',
        destination: 'billing',
        destination_type: 'queue',
        routing_key: 'billing',
        arguments: {},
        properties_key: 'billing',
      },
      {
        source: 'orders',
        vhost: '/',
        destination: 'billing',
        destination_type: 'queue',
        routing_key: 'order.*',
        arguments: {},
        properties_key: 'order.*',
      },
    ];
    expect(bindingSpecs(bindings)).toEqual([toOrders]);
  });
});

describe('queueRecreatePlan', () => {
  it('keeps the name through a temporary queue, binding each queue before unbinding the other', () => {
    const plan = queueRecreatePlan('billing', 'billing', [toOrders], 'billing.tmp');
    expect(plan.map(stepLabel)).toEqual([
      'Create queue billing.tmp',
      'Bind orders to queue billing.tmp with key order.*',
      'Unbind orders to queue billing with key order.*',
      'Move messages from billing to billing.tmp',
      'Delete queue billing',
      'Create queue billing',
      'Bind orders to queue billing with key order.*',
      'Unbind orders to queue billing.tmp with key order.*',
      'Move messages from billing.tmp to billing',
      'Delete queue billing.tmp',
    ]);
  });

  it('renames without a temporary queue', () => {
    const plan = queueRecreatePlan('billing', 'invoices', [toOrders], 'unused');
    expect(plan.map(stepLabel)).toEqual([
      'Create queue invoices',
      'Bind orders to queue invoices with key order.*',
      'Unbind orders to queue billing with key order.*',
      'Move messages from billing to invoices',
      'Delete queue billing',
    ]);
  });

  it('still moves the messages of a queue without bindings', () => {
    expect(
      queueRecreatePlan('a', 'b', [], 'unused').map((recreateStep) => recreateStep.kind),
    ).toEqual(['declare', 'move', 'delete']);
  });
});

describe('exchangeRecreatePlan', () => {
  const outgoing: BindingSpec = { ...toOrders };
  const incoming: BindingSpec = {
    source: 'all-events',
    destinationType: 'exchange',
    destination: 'orders',
    routingKey: '',
    arguments: { 'x-match': 'any' },
  };

  it('keeps the name: deletes, declares again and makes the bindings both ways', () => {
    expect(exchangeRecreatePlan('orders', 'orders', [outgoing], [incoming])).toEqual([
      { kind: 'delete', object: 'exchange', name: 'orders' },
      { kind: 'declare', object: 'exchange', name: 'orders' },
      { kind: 'bind', binding: outgoing },
      { kind: 'bind', binding: incoming },
    ]);
  });

  it('renames: the new exchange is bound before the old one goes', () => {
    expect(exchangeRecreatePlan('orders', 'sales', [outgoing], [incoming])).toEqual([
      { kind: 'declare', object: 'exchange', name: 'sales' },
      { kind: 'bind', binding: { ...outgoing, source: 'sales' } },
      { kind: 'bind', binding: { ...incoming, destination: 'sales' } },
      { kind: 'delete', object: 'exchange', name: 'orders' },
    ]);
  });
});

describe('stepLabel', () => {
  it('leaves out an empty routing key', () => {
    expect(stepLabel({ kind: 'bind', binding: { ...toOrders, routingKey: '' } })).toBe(
      'Bind orders to queue billing',
    );
  });
});

describe('graphBindings and referencesTo', () => {
  const node = (id: string, kind: 'queue' | 'exchange', name: string): TopologyNode => ({
    id,
    kind,
    vhost: '/',
    name,
    type: kind === 'queue' ? 'classic' : 'topic',
    durable: true,
    autoDelete: false,
    arguments: {},
    effectivePolicy: {},
    builtin: false,
  });
  const orders = node('x:orders', 'exchange', 'orders');
  const billing = node('q:billing', 'queue', 'billing');
  const dlx = node('x:dlx', 'exchange', 'dlx');
  const topology: Pick<Topology, 'nodes' | 'edges'> = {
    nodes: [orders, billing, dlx, node('x:', 'exchange', '')],
    edges: [
      { id: '1', kind: 'binding', source: 'x:orders', target: 'q:billing', routingKey: 'o.*' },
      {
        id: '2',
        kind: 'binding',
        source: 'x:',
        target: 'q:billing',
        routingKey: 'billing',
        implicit: true,
      },
      { id: '3', kind: 'dead-letter', source: 'q:billing', target: 'x:dlx' },
      { id: '4', kind: 'alternate', source: 'x:orders', target: 'x:dlx' },
    ],
  };

  it('lists the explicit bindings of a queue and of an exchange', () => {
    const spec = {
      source: 'orders',
      destinationType: 'queue',
      destination: 'billing',
      routingKey: 'o.*',
      arguments: {},
    };
    expect(graphBindings(topology, billing)).toEqual({ incoming: [spec], outgoing: [] });
    expect(graphBindings(topology, orders)).toEqual({ incoming: [], outgoing: [spec] });
  });

  it('names the objects whose settings point at an exchange', () => {
    expect(referencesTo(topology, dlx)).toEqual([
      { kind: 'dead-letter', name: 'billing' },
      { kind: 'alternate', name: 'orders' },
    ]);
    expect(referencesTo(topology, billing)).toEqual([]);
  });
});
