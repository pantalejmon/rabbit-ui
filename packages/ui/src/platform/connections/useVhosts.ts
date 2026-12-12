import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from './connections.api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Vhost } from '@rabbit-ui/core/management/resources.dto';
export const useVhosts = (connId: string | undefined): UseQueryResult<Vhost[]> =>
  useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => connectionsApi.vhosts(connId!),
    enabled: !!connId,
    staleTime: 30_000,
  });
