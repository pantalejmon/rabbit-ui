import type { EnvironmentTag } from '../connections/contract.js';

/**
 * The parts of a RabbitMQ Cluster Operator `RabbitmqCluster` (`rabbitmq.com/v1beta1`) that
 * discovery reads (docs/kubernetes.md#discovery). Everything is optional: a cluster that is
 * still being created has no status yet.
 */
export interface RabbitmqClusterResource {
  metadata?: {
    name?: string;
    namespace?: string;
    annotations?: Record<string, string>;
  };
  spec?: {
    tls?: { secretName?: string; disableNonTLSListeners?: boolean };
  };
  status?: {
    defaultUser?: {
      secretReference?: {
        name?: string;
        namespace?: string;
        keys?: Record<string, string>;
      };
      serviceReference?: { name?: string; namespace?: string };
    };
  };
}

/** Annotations on a `RabbitmqCluster` that rabbit-ui reads. */
export const ANNOTATION_ENVIRONMENT = 'rabbit-ui.io/environment';
export const ANNOTATION_READ_ONLY = 'rabbit-ui.io/read-only';
export const ANNOTATION_NAME = 'rabbit-ui.io/name';

const ENVIRONMENTS: readonly EnvironmentTag[] = ['dev', 'test', 'staging', 'prod', 'other'];

/** Ports the Cluster Operator gives the cluster's client service. */
const MANAGEMENT_PORT = 15672;
const MANAGEMENT_TLS_PORT = 15671;
const AMQP_PORT = 5672;
const AMQPS_PORT = 5671;

export interface DiscoveryDefaults {
  environment: EnvironmentTag;
  readOnly: boolean;
}

/** A discovered cluster as a connection; the credentials come from `secret`. */
export interface DiscoveredCluster {
  id: string;
  name: string;
  namespace: string;
  clusterName: string;
  managementUrl: string;
  amqpUrl: string;
  environment: EnvironmentTag;
  readOnly: boolean;
  /** The default user's secret and its keys; missing until the operator has created it. */
  secret?: { namespace: string; name: string; usernameKey: string; passwordKey: string };
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The connection id of the cluster `name` in `namespace`: `k8s-<namespace>-<name>`. */
export function discoveredConnectionId(namespace: string, name: string): string {
  return `k8s-${slug(namespace)}-${slug(name)}`;
}

/**
 * Where to reach a cluster and how to label it. Inside Kubernetes the client service answers on
 * `<service>.<namespace>.svc`; plain listeners are used unless the cluster has only TLS ones.
 * Annotations override the defaults: `rabbit-ui.io/environment` (`dev`, `test`, `staging`,
 * `prod`, `other`), `rabbit-ui.io/read-only` (`true` / `false`) and `rabbit-ui.io/name`.
 */
export function discoveredCluster(
  cluster: RabbitmqClusterResource,
  defaults: DiscoveryDefaults,
): DiscoveredCluster | undefined {
  const clusterName = cluster.metadata?.name;
  const namespace = cluster.metadata?.namespace;
  if (!clusterName || !namespace) {
    return undefined;
  }
  const annotations = cluster.metadata?.annotations ?? {};
  const service = cluster.status?.defaultUser?.serviceReference;
  const host = `${service?.name ?? clusterName}.${service?.namespace ?? namespace}.svc`;
  const tlsOnly = Boolean(cluster.spec?.tls?.secretName && cluster.spec.tls.disableNonTLSListeners);
  const environment = ENVIRONMENTS.find(
    (environmentTag) => environmentTag === annotations[ANNOTATION_ENVIRONMENT],
  );
  const readOnly = annotations[ANNOTATION_READ_ONLY];
  const ref = cluster.status?.defaultUser?.secretReference;
  return {
    id: discoveredConnectionId(namespace, clusterName),
    name: annotations[ANNOTATION_NAME] || `${clusterName} (${namespace})`,
    namespace,
    clusterName,
    managementUrl: tlsOnly
      ? `https://${host}:${MANAGEMENT_TLS_PORT}`
      : `http://${host}:${MANAGEMENT_PORT}`,
    amqpUrl: tlsOnly ? `amqps://${host}:${AMQPS_PORT}` : `amqp://${host}:${AMQP_PORT}`,
    environment: environment ?? defaults.environment,
    readOnly: readOnly === 'true' ? true : readOnly === 'false' ? false : defaults.readOnly,
    ...(ref?.name && {
      secret: {
        namespace: ref.namespace ?? namespace,
        name: ref.name,
        usernameKey: ref.keys?.username ?? 'username',
        passwordKey: ref.keys?.password ?? 'password',
      },
    }),
  };
}
