import {
  managedObject,
  TOPOLOGY_RESOURCES,
} from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type {
  ManagedObject,
  TopologyResource,
} from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { KubeApiError } from '../../platform/kubernetes/kube-api.error.js';
import { type KubeApi } from '../../platform/kubernetes/kube.api.js';
import type { ManagedObjects } from './managed-objects.dto.js';

const API = '/apis/rabbitmq.com/v1beta1';

/**
 * Every object the Messaging Topology Operator declares in `namespaces` (all when empty), by
 * the connection of the cluster it belongs to (docs/kubernetes.md#topology-operator). A kind
 * whose resource is not installed is skipped silently – the operator is optional.
 */
export async function listManagedObjects(
  api: KubeApi,
  namespaces: readonly string[],
): Promise<ManagedObjects> {
  const scopes = namespaces.length > 0 ? namespaces : [undefined];
  const forbidden = new Set<string>();
  const notes: string[] = [];
  const byConnection = new Map<string, ManagedObject[]>();
  const lists = TOPOLOGY_RESOURCES.flatMap((type) =>
    scopes.map(async (ns) => {
      const path =
        ns === undefined
          ? `${API}/${type.plural}`
          : `${API}/namespaces/${encodeURIComponent(ns)}/${type.plural}`;
      try {
        const list = await api.get<{ items?: TopologyResource[] }>(path);
        return { type, items: list.items ?? [] };
      } catch (error) {
        if (error instanceof KubeApiError && error.status === 404) {
          return { type, items: [] };
        }
        if (error instanceof KubeApiError && error.status === 403) {
          forbidden.add(type.plural);
        } else {
          notes.push(`Listing ${type.kind} resources failed: ${(error as Error).message}`);
        }
        return { type, items: [] };
      }
    }),
  );
  for (const { type, items } of await Promise.all(lists)) {
    for (const item of items) {
      const found = managedObject(item, type);
      if (found) {
        const objects = byConnection.get(found.connectionId) ?? [];
        objects.push(found.object);
        byConnection.set(found.connectionId, objects);
      }
    }
  }
  if (forbidden.size > 0) {
    notes.push(
      `rabbit-ui's service account may not list ${[...forbidden].join(', ')}.rabbitmq.com – ` +
        'objects they declare are not marked as managed by Kubernetes',
    );
  }
  return { byConnection, notes: [...new Set(notes)] };
}
