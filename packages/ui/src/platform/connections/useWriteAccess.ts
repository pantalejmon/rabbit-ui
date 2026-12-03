import { useConnections, useMeta } from './queries';

export interface WriteAccess {
  writable: boolean;
  /** Why writing is not possible – shown as a tooltip on disabled actions. */
  reason?: string;
  environment?: string;
}

/** Whether writes are allowed for a connection. The server enforces the same rules. */
export function useWriteAccess(connId: string | undefined): WriteAccess {
  const meta = useMeta();
  const connections = useConnections();
  const conn = connections.data?.find((c) => c.id === connId);
  if (meta.data?.readOnly) {
    return { writable: false, reason: 'This rabbit-ui server is read-only' };
  }
  if (!meta.data || !conn) {
    return { writable: false, reason: 'Loading…' };
  }
  if (conn.readOnly) {
    return {
      writable: false,
      reason: 'This connection is read-only',
      environment: conn.environment,
    };
  }
  return { writable: true, environment: conn.environment };
}
