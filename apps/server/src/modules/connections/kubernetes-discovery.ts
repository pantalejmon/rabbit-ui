import {
  discoveredCluster,
  type DiscoveredCluster,
  type DiscoveryDefaults,
  type RabbitmqClusterResource,
} from '@rabbit-ui/core/kubernetes/rabbitmq-cluster';
import type { KubernetesDiscoveryStatus } from '@rabbit-ui/core/connections/contract';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator';
import { KubeApiError, type KubeApi } from '../../platform/kubernetes/kube-api.js';
import type { ConnectionConfig } from '../../platform/config/config.js';
import type { ConnectionRegistry } from './connection-registry.js';
import { listManagedObjects } from './topology-resources.js';

const CLUSTERS = '/apis/rabbitmq.com/v1beta1';

export interface DiscoveryOptions {
  /** Empty: every namespace (needs cluster-wide permissions). */
  namespaces: readonly string[];
  defaults: DiscoveryDefaults;
  /** Read the default user's secret; off with `auth.mode: rabbitmq` (users bring their own). */
  credentials: boolean;
  intervalMs: number;
}

interface Logger {
  warn: (obj: object, msg: string) => void;
}

interface Secret {
  data?: Record<string, string>;
}

const decode = (encoded: string | undefined) =>
  encoded === undefined ? undefined : Buffer.from(encoded, 'base64').toString('utf8');

/** Why a list call failed, in words an operator can act on. */
function listError(error: unknown, namespace: string | undefined): string {
  const where = namespace ? `namespace "${namespace}"` : 'the cluster';
  if (error instanceof KubeApiError && error.status === 404) {
    return `No RabbitmqCluster resource in ${where} – is the RabbitMQ Cluster Operator installed?`;
  }
  if (error instanceof KubeApiError && error.status === 403) {
    return `rabbit-ui's service account may not list RabbitmqClusters in ${where} (docs/kubernetes.md#discovery)`;
  }
  return `Listing RabbitmqClusters in ${where} failed: ${(error as Error).message}`;
}

/**
 * Offers every `RabbitmqCluster` of the Cluster Operator as a connection, with its default
 * user's credentials (docs/kubernetes.md#discovery), with the objects the Messaging Topology
 * Operator declares on them. Refreshed every `intervalMs`; a failed refresh keeps the
 * connections found before.
 */
export class KubernetesDiscovery {
  private timer: NodeJS.Timeout | undefined;
  private current: KubernetesDiscoveryStatus = { enabled: true, clusters: 0, notes: [] };
  private managed: ReadonlyMap<string, readonly ManagedObject[]> = new Map();

  constructor(
    private readonly api: KubeApi,
    private readonly registry: ConnectionRegistry,
    private readonly options: DiscoveryOptions,
    private readonly log: Logger,
  ) {}

  status(): KubernetesDiscoveryStatus {
    return this.current;
  }

  /** Objects of a discovered connection that the Messaging Topology Operator declares. */
  managedObjects(connectionId: string): readonly ManagedObject[] {
    return this.managed.get(connectionId) ?? [];
  }

  /** Refreshes every `intervalMs` from now on; the first refresh is the caller's to await. */
  start(): void {
    this.timer = setTimeout(
      () => void this.refresh().finally(() => this.start()),
      this.options.intervalMs,
    );
    this.timer.unref();
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  async refresh(): Promise<void> {
    const notes: string[] = [];
    let clusters: RabbitmqClusterResource[];
    try {
      clusters = await this.listClusters();
    } catch (cause) {
      const error = (cause as Error).message;
      this.log.warn({ error }, 'Kubernetes discovery failed');
      this.current = { ...this.current, error, lastRunAt: new Date().toISOString() };
      return;
    }
    const found: ConnectionConfig[] = [];
    for (const resource of clusters) {
      const cluster = discoveredCluster(resource, this.options.defaults);
      if (!cluster) {
        continue;
      }
      try {
        found.push(await this.connection(cluster));
      } catch (error) {
        notes.push(`${cluster.name}: ${(error as Error).message}`);
      }
    }
    notes.push(...this.registry.replaceDiscovered(found));
    const managed = await listManagedObjects(this.api, this.options.namespaces);
    this.managed = managed.byConnection;
    notes.push(...managed.notes);
    for (const note of notes) {
      this.log.warn({ note }, 'Kubernetes discovery skipped a cluster');
    }
    this.current = {
      enabled: true,
      clusters: found.length,
      notes,
      lastRunAt: new Date().toISOString(),
    };
  }

  private async listClusters(): Promise<RabbitmqClusterResource[]> {
    const namespaces = this.options.namespaces.length > 0 ? this.options.namespaces : [undefined];
    const lists = await Promise.all(
      namespaces.map((ns) =>
        this.api
          .get<{ items?: RabbitmqClusterResource[] }>(
            ns === undefined
              ? `${CLUSTERS}/rabbitmqclusters`
              : `${CLUSTERS}/namespaces/${encodeURIComponent(ns)}/rabbitmqclusters`,
          )
          .catch((error: unknown) => {
            throw new Error(listError(error, ns), { cause: error });
          }),
      ),
    );
    return lists.flatMap((list) => list.items ?? []);
  }

  private async connection(cluster: DiscoveredCluster): Promise<ConnectionConfig> {
    const base: ConnectionConfig = {
      id: cluster.id,
      name: cluster.name,
      managementUrl: cluster.managementUrl,
      amqpUrl: cluster.amqpUrl,
      environment: cluster.environment,
      readOnly: cluster.readOnly,
    };
    if (!this.options.credentials) {
      return base;
    }
    if (!cluster.secret) {
      throw new Error('the operator has not created the default user yet');
    }
    const { namespace, name, usernameKey, passwordKey } = cluster.secret;
    let secret: Secret;
    try {
      secret = await this.api.get<Secret>(
        `/api/v1/namespaces/${encodeURIComponent(namespace)}/secrets/${encodeURIComponent(name)}`,
      );
    } catch (error) {
      const status = error instanceof KubeApiError ? error.status : 0;
      throw new Error(
        status === 403
          ? `rabbit-ui's service account may not read secret ${namespace}/${name}`
          : `secret ${namespace}/${name} not readable: ${(error as Error).message}`,
        { cause: error },
      );
    }
    const username = decode(secret.data?.[usernameKey]);
    const password = decode(secret.data?.[passwordKey]);
    if (!username || password === undefined) {
      throw new Error(`secret ${namespace}/${name} has no "${usernameKey}" / "${passwordKey}"`);
    }
    return { ...base, username, password };
  }
}
