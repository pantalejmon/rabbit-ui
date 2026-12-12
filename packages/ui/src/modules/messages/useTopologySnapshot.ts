import { useQuery } from '@tanstack/react-query';
import { brokerApi } from '@platform/api/broker.api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';

/** The topology changes rarely while a form is open; a short-lived snapshot is enough. */
const TOPOLOGY_SNAPSHOT_STALE_MS = 15_000;

/** The vhost's topology for the route preview and the replay shortcut. */
export function useTopologySnapshot(connId: string, vhost: string): UseQueryResult<Topology> {
  return useQuery({
    queryKey: ['topology-snapshot', connId, vhost],
    queryFn: () => brokerApi.topology(connId, vhost),
    staleTime: TOPOLOGY_SNAPSHOT_STALE_MS,
  });
}
