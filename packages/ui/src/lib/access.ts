import { useQuery } from '@tanstack/react-query';
import { api } from './api';

/** Whether writes are allowed for a connection, and why not. The server enforces the same rules. */
export function useWriteAccess(connId: string | undefined): {
  writable: boolean;
  reason?: string;
  environment?: string;
} {
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity });
  const connections = useQuery({ queryKey: ['connections'], queryFn: api.connections });
  const conn = connections.data?.find((c) => c.id === connId);
  if (meta.data?.readOnly) return { writable: false, reason: 'This rabbit-ui server is read-only' };
  if (conn?.readOnly)
    return {
      writable: false,
      reason: 'This connection is read-only',
      environment: conn.environment,
    };
  if (!meta.data || !conn) return { writable: false, reason: 'Loading…' };
  return { writable: true, environment: conn.environment };
}
