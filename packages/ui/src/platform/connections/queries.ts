import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from './connections.api';

/** Shared query hooks – one cache key per resource so every component reads the same data. */
export const useMeta = () =>
  useQuery({ queryKey: ['meta'], queryFn: connectionsApi.meta, staleTime: Infinity });

export const useConnections = () =>
  useQuery({ queryKey: ['connections'], queryFn: connectionsApi.list });

export const useCapabilities = (connId: string | undefined) =>
  useQuery({
    queryKey: ['capabilities', connId],
    queryFn: () => connectionsApi.capabilities(connId!),
    enabled: !!connId,
    retry: false,
  });

export const useVhosts = (connId: string | undefined) =>
  useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => connectionsApi.vhosts(connId!),
    enabled: !!connId,
    staleTime: 30_000,
  });
