import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from './connections.api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
export const useConnections = (): UseQueryResult<ConnectionSummary[]> =>
  useQuery({ queryKey: ['connections'], queryFn: connectionsApi.list });
