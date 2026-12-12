import { describe, expect, it } from 'vitest';
import {
  bindingKey,
  managedIndex,
  managedKey,
  managedObject,
  resourceLabel,
  TOPOLOGY_RESOURCES,
} from '../src/kubernetes/topology-operator.logic.js';
import type { TopologyResource } from '../src/kubernetes/topology-operator.dto.js';

const type = (plural: string) =>
  TOPOLOGY_RESOURCES.find((resourceType) => resourceType.plural === plural)!;

const resource = (spec: TopologyResource['spec'], name = 'r1'): TopologyResource => ({
  metadata: { name, namespace: 'messaging' },
  spec: { rabbitmqClusterReference: { name: 'orders' }, ...spec },
});

describe('managedObject', () => {
  it('maps a Queue to the discovered connection of its cluster, in the default vhost', () => {
    expect(managedObject(resource({ name: 'payments' }), type('queues'))).toEqual({
      connectionId: 'k8s-messaging-orders',
      object: {
        kind: 'queue',
        vhost: '/',
        name: 'payments',
        resource: { kind: 'Queue', namespace: 'messaging', name: 'r1' },
      },
    });
  });

  it('uses the cluster reference namespace when it names one', () => {
    const topologyResource = resource({
      name: 'p',
      rabbitmqClusterReference: { name: 'orders', namespace: 'infra' },
    });
    expect(managedObject(topologyResource, type('policies'))?.connectionId).toBe(
      'k8s-infra-orders',
    );
  });

  it('reads a Binding by its ends and routing key', () => {
    const topologyResource = resource({
      vhost: 'shop',
      source: 'orders',
      destination: 'billing',
      destinationType: 'queue',
    });
    expect(managedObject(topologyResource, type('bindings'))?.object).toMatchObject({
      kind: 'binding',
      vhost: 'shop',
      name: 'orders',
      binding: { destinationType: 'queue', destination: 'billing', routingKey: '' },
    });
  });

  it('skips resources it cannot match', () => {
    expect(managedObject(resource({}), type('queues'))).toBeUndefined();
    expect(
      managedObject(
        { metadata: { name: 'q', namespace: 'm' }, spec: { name: 'q' } },
        type('queues'),
      ),
    ).toBeUndefined();
    expect(
      managedObject(
        resource({ source: 'x', destination: 'q', destinationType: 'stream' }),
        type('bindings'),
      ),
    ).toBeUndefined();
  });
});

describe('managedIndex', () => {
  it('finds objects by kind, vhost and name, and bindings by their ends', () => {
    const queue = managedObject(resource({ name: 'payments' }), type('queues'))!.object;
    const exchange = managedObject(resource({ name: 'payments' }), type('exchanges'))!.object;
    const binding = managedObject(
      resource({
        source: 'orders',
        destination: 'payments',
        destinationType: 'queue',
        routingKey: 'eu.#',
      }),
      type('bindings'),
    )!.object;
    const index = managedIndex([queue, exchange, binding]);
    expect(index.get(managedKey('queue', '/', 'payments'))).toBe(queue);
    expect(index.get(managedKey('exchange', '/', 'payments'))).toBe(exchange);
    expect(index.get(managedKey('queue', 'other', 'payments'))).toBeUndefined();
    expect(index.get(bindingKey('/', 'orders', 'queue', 'payments', 'eu.#'))).toBe(binding);
    expect(index.get(bindingKey('/', 'orders', 'queue', 'payments', ''))).toBeUndefined();
  });

  it('keeps the first of two resources declaring the same object', () => {
    const first = managedObject(resource({ name: 'q' }, 'a'), type('queues'))!.object;
    const second = managedObject(resource({ name: 'q' }, 'b'), type('queues'))!.object;
    expect(resourceLabel(managedIndex([first, second]).get(managedKey('queue', '/', 'q'))!)).toBe(
      'Queue messaging/a',
    );
  });
});
