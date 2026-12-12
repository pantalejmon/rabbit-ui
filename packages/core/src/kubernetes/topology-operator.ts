import { discoveredConnectionId } from './rabbitmq-cluster.js';

/**
 * Objects the RabbitMQ Messaging Topology Operator declares from Kubernetes resources
 * (docs/kubernetes.md#topology-operator). The operator puts back what a resource declares, so
 * rabbit-ui marks these objects and warns before changing them.
 */
export type ManagedKind =
  | 'queue'
  | 'exchange'
  | 'binding'
  | 'policy'
  | 'operator-policy'
  | 'shovel'
  | 'federation-upstream';

/** The resource kinds rabbit-ui reads (`rabbitmq.com/v1beta1`) and what each declares. */
export const TOPOLOGY_RESOURCES: readonly {
  plural: string;
  kind: string;
  declares: ManagedKind;
}[] = [
  { plural: 'queues', kind: 'Queue', declares: 'queue' },
  { plural: 'exchanges', kind: 'Exchange', declares: 'exchange' },
  { plural: 'bindings', kind: 'Binding', declares: 'binding' },
  { plural: 'policies', kind: 'Policy', declares: 'policy' },
  { plural: 'operatorpolicies', kind: 'OperatorPolicy', declares: 'operator-policy' },
  { plural: 'shovels', kind: 'Shovel', declares: 'shovel' },
  { plural: 'federations', kind: 'Federation', declares: 'federation-upstream' },
];

/** The parts of a Topology Operator resource rabbit-ui reads; all optional until validated. */
export interface TopologyResource {
  metadata?: { name?: string; namespace?: string };
  spec?: {
    name?: string;
    vhost?: string;
    source?: string;
    destination?: string;
    destinationType?: string;
    routingKey?: string;
    rabbitmqClusterReference?: { name?: string; namespace?: string };
  };
}

export interface ManagedObject {
  kind: ManagedKind;
  vhost: string;
  /** The object's name; for a binding, its source exchange. */
  name: string;
  binding?: { destinationType: 'queue' | 'exchange'; destination: string; routingKey: string };
  /** The resource that declares it. */
  resource: { kind: string; namespace: string; name: string };
}

/** The operator's default vhost when a resource names none. */
const DEFAULT_VHOST = '/';

/**
 * The connection a resource belongs to and the object it declares. Only resources that point at
 * a `RabbitmqCluster` by name can be matched to a discovered connection; those that use a
 * `connectionSecret` cannot.
 */
export function managedObject(
  resource: TopologyResource,
  type: (typeof TOPOLOGY_RESOURCES)[number],
): { connectionId: string; object: ManagedObject } | undefined {
  const namespace = resource.metadata?.namespace;
  const resourceName = resource.metadata?.name;
  const spec = resource.spec;
  const cluster = spec?.rabbitmqClusterReference?.name;
  if (!namespace || !resourceName || !spec || !cluster) {
    return undefined;
  }
  const vhost = spec.vhost || DEFAULT_VHOST;
  const base = { vhost, resource: { kind: type.kind, namespace, name: resourceName } };
  const connectionId = discoveredConnectionId(
    spec.rabbitmqClusterReference?.namespace || namespace,
    cluster,
  );
  if (type.declares === 'binding') {
    const destinationType = spec.destinationType;
    if (
      !spec.source ||
      !spec.destination ||
      (destinationType !== 'queue' && destinationType !== 'exchange')
    ) {
      return undefined;
    }
    return {
      connectionId,
      object: {
        ...base,
        kind: 'binding',
        name: spec.source,
        binding: {
          destinationType,
          destination: spec.destination,
          routingKey: spec.routingKey ?? '',
        },
      },
    };
  }
  return spec.name
    ? { connectionId, object: { ...base, kind: type.declares, name: spec.name } }
    : undefined;
}

/** Look-up key of a queue, exchange, policy, shovel or upstream. */
export function managedKey(kind: ManagedKind, vhost: string, name: string): string {
  return JSON.stringify([kind, vhost, name]);
}

/**
 * Look-up key of a binding. Bindings are matched without their arguments: a binding resource
 * with arguments marks every binding between the same ends with the same routing key.
 */
export function bindingKey(
  vhost: string,
  source: string,
  destinationType: 'queue' | 'exchange',
  destination: string,
  routingKey: string,
): string {
  return JSON.stringify(['binding', vhost, source, destinationType, destination, routingKey]);
}

/** Managed objects by key; when two resources declare the same object, the first one wins. */
export function managedIndex(
  objects: readonly ManagedObject[],
): ReadonlyMap<string, ManagedObject> {
  const index = new Map<string, ManagedObject>();
  for (const object of objects) {
    const key = object.binding
      ? bindingKey(
          object.vhost,
          object.name,
          object.binding.destinationType,
          object.binding.destination,
          object.binding.routingKey,
        )
      : managedKey(object.kind, object.vhost, object.name);
    if (!index.has(key)) {
      index.set(key, object);
    }
  }
  return index;
}

/** "Queue messaging/orders" – how the UI names the resource. */
export function resourceLabel(managed: ManagedObject): string {
  return `${managed.resource.kind} ${managed.resource.namespace}/${managed.resource.name}`;
}
