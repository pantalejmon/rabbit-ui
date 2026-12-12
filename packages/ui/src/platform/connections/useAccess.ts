import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';
import { useConnections } from './useConnections';
import { useMeta } from './useMeta';
import { roleRefusal } from './useWriteAccess';
import type { Access, WriteAccess } from './write-access.dto';

/** What the signed-in user may do on a connection. The server enforces the same rules. */
export function useAccess(connId: string | undefined): Access {
  const meta = useMeta();
  const connections = useConnections();
  const conn = connections.data?.find((connection) => connection.id === connId);

  const read = (action: GuardedAction): WriteAccess => {
    if (!conn) {
      return { writable: false, reason: 'Loading…' };
    }
    const refused = roleRefusal(conn, action);
    return refused
      ? { writable: false, reason: refused, environment: conn.environment }
      : { writable: true, environment: conn.environment };
  };

  const write = (action: GuardedAction): WriteAccess => {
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
    return read(action);
  };

  return { write, read };
}
