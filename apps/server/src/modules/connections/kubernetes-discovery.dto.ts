import type { DiscoveryDefaults } from '@rabbit-ui/core/kubernetes/rabbitmq-cluster.dto';

export interface DiscoveryOptions {
  /** Empty: every namespace (needs cluster-wide permissions). */
  namespaces: readonly string[];
  defaults: DiscoveryDefaults;
  /** Read the default user's secret; off with `auth.mode: rabbitmq` (users bring their own). */
  credentials: boolean;
  intervalMs: number;
}
