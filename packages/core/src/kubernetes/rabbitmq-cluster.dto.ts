import type { EnvironmentTag } from '../connections/contract.dto.js';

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
