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
