import { withClients } from '@rabbit-ui/core/topology/clients.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { usePoll } from '@platform/shell/usePoll';
import { topologyApi } from '../topology.api';
import type { ClientLayerState } from './client-layer.dto';

/**
 * The topology with the clients layer drawn in when `enabled` (docs/topology.md#clients). The
 * layer is polled separately from the live feed: clients come and go without topology events.
 */
export function useClientLayer(
  connId: string,
  vhost: string | undefined,
  topology: Topology | undefined,
  enabled: boolean,
): ClientLayerState {
  const poll = usePoll();
  const layer = useQuery({
    queryKey: ['topology-clients', connId, vhost],
    queryFn: () => topologyApi.clients(connId, vhost ?? ''),
    enabled: enabled && vhost !== undefined,
    refetchInterval: poll,
    retry: false,
  });
  const data = enabled ? layer.data : undefined;
  const merged = useMemo(
    () => (topology && data ? withClients(topology, data) : topology),
    [topology, data],
  );
  return { topology: merged, layer: data, problem: enabled ? layer.error : null };
}
