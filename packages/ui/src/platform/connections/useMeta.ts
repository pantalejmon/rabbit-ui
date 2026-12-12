import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from './connections.api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { AppMeta } from '@rabbit-ui/core/connections/contract.dto';
/** Shared query hooks – one cache key per resource so every component reads the same data. */
export const useMeta = (): UseQueryResult<AppMeta> =>
  useQuery({ queryKey: ['meta'], queryFn: connectionsApi.meta, staleTime: Infinity });
