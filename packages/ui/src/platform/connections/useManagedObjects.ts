import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { managedIndex } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { connectionsApi } from './connections.api';
import { useConnections } from './useConnections';

/** The server reads the resources about once a minute (docs/kubernetes.md#topology-operator). */
const MANAGED_OBJECTS_STALE_MS = 30_000;

const NONE: ReadonlyMap<string, ManagedObject> = new Map();

/**
 * Objects of a connection the Messaging Topology Operator declares, by `managedKey` /
 * `bindingKey`. Empty for connections not discovered in Kubernetes.
 */
export function useManagedObjects(connId: string | undefined): ReadonlyMap<string, ManagedObject> {
  const connections = useConnections();
  const discovered =
    connections.data?.find((connection) => connection.id === connId)?.source === 'kubernetes' &&
    !!connId;
  const query = useQuery({
    queryKey: ['kubernetes-objects', connId],
    queryFn: () => connectionsApi.kubernetesObjects(connId!),
    enabled: discovered,
    staleTime: MANAGED_OBJECTS_STALE_MS,
    refetchInterval: MANAGED_OBJECTS_STALE_MS,
  });
  return useMemo(() => (query.data ? managedIndex(query.data) : NONE), [query.data]);
}
