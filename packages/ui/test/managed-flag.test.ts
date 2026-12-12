import { describe, expect, it } from 'vitest';
import { managedIndex } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { managedFlag } from '../src/modules/topology/canvas/node-model.logic';

const declared: ManagedObject = {
  kind: 'queue',
  vhost: 'shop',
  name: 'orders',
  resource: { kind: 'Queue', namespace: 'messaging', name: 'orders-queue' },
};

const node = (kind: TopologyNode['kind'], name: string) =>
  ({ id: `${kind}:${name}`, kind, vhost: 'shop', name }) as TopologyNode;

describe('managedFlag', () => {
  it('names the Kubernetes resource that declares the object', () => {
    expect(managedFlag(node('queue', 'orders'), managedIndex([declared]))).toEqual({
      label: 'Kubernetes',
      tone: 'info',
      title: 'Declared by Queue messaging/orders-queue',
    });
  });

  it('leaves other objects, other kinds and pages without Kubernetes alone', () => {
    const index = managedIndex([declared]);
    expect(managedFlag(node('queue', 'billing'), index)).toBeUndefined();
    expect(managedFlag(node('exchange', 'orders'), index)).toBeUndefined();
    expect(managedFlag(node('queue', 'orders'), undefined)).toBeUndefined();
  });
});
