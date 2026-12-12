import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from './connections.api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Capabilities } from '@rabbit-ui/core/capabilities/capabilities.dto';
export const useCapabilities = (connId: string | undefined): UseQueryResult<Capabilities> =>
  useQuery({
    queryKey: ['capabilities', connId],
    queryFn: () => connectionsApi.capabilities(connId!),
    enabled: !!connId,
    retry: false,
  });
