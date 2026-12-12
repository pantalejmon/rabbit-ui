import { describe, expect, it } from 'vitest';
import { discoveredCluster } from '../src/kubernetes/rabbitmq-cluster.logic.js';
import type { RabbitmqClusterResource } from '../src/kubernetes/rabbitmq-cluster.dto.js';

const defaults = { environment: 'other', readOnly: true } as const;

const cluster = (extra: Partial<RabbitmqClusterResource> = {}): RabbitmqClusterResource => ({
  metadata: { name: 'orders', namespace: 'messaging' },
  status: {
    defaultUser: {
      secretReference: {
        name: 'orders-default-user',
        namespace: 'messaging',
        keys: { username: 'username', password: 'password' },
      },
      serviceReference: { name: 'orders', namespace: 'messaging' },
    },
  },
  ...extra,
});

describe('discoveredCluster', () => {
  it('reaches the client service inside the cluster with the default user', () => {
    expect(discoveredCluster(cluster(), defaults)).toEqual({
      id: 'k8s-messaging-orders',
      name: 'orders (messaging)',
      namespace: 'messaging',
      clusterName: 'orders',
      managementUrl: 'http://orders.messaging.svc:15672',
      amqpUrl: 'amqp://orders.messaging.svc:5672',
      environment: 'other',
      readOnly: true,
      secret: {
        namespace: 'messaging',
        name: 'orders-default-user',
        usernameKey: 'username',
        passwordKey: 'password',
      },
    });
  });

  it('uses the TLS listeners when the cluster has no others', () => {
    const discovered = discoveredCluster(
      cluster({ spec: { tls: { secretName: 'tls', disableNonTLSListeners: true } } }),
      defaults,
    );
    expect(discovered?.managementUrl).toBe('https://orders.messaging.svc:15671');
    expect(discovered?.amqpUrl).toBe('amqps://orders.messaging.svc:5671');
    const both = discoveredCluster(cluster({ spec: { tls: { secretName: 'tls' } } }), defaults);
    expect(both?.managementUrl).toBe('http://orders.messaging.svc:15672');
  });

  it('takes environment, read-only and name from annotations, ignoring unknown values', () => {
    const annotated = (annotations: Record<string, string>) =>
      discoveredCluster(
        cluster({ metadata: { name: 'orders', namespace: 'messaging', annotations } }),
        defaults,
      );
    expect(
      annotated({
        'rabbit-ui.io/environment': 'prod',
        'rabbit-ui.io/read-only': 'false',
        'rabbit-ui.io/name': 'Orders',
      }),
    ).toMatchObject({ environment: 'prod', readOnly: false, name: 'Orders' });
    expect(
      annotated({ 'rabbit-ui.io/environment': 'production', 'rabbit-ui.io/read-only': 'no' }),
    ).toMatchObject({ environment: 'other', readOnly: true });
  });

  it('falls back to the cluster name while the operator has not written its status', () => {
    const discovered = discoveredCluster(
      { metadata: { name: 'new', namespace: 'team-a' } },
      defaults,
    );
    expect(discovered).toMatchObject({
      id: 'k8s-team-a-new',
      managementUrl: 'http://new.team-a.svc:15672',
    });
    expect(discovered?.secret).toBeUndefined();
  });

  it('skips a resource without name or namespace', () => {
    expect(discoveredCluster({ metadata: { name: 'x' } }, defaults)).toBeUndefined();
    expect(discoveredCluster({}, defaults)).toBeUndefined();
  });
});
