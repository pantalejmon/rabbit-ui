import { ACTION_ROLE, allows } from '@rabbit-ui/core/platform/access.logic';
import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { useConnections, useMeta } from './queries';

export interface WriteAccess {
  writable: boolean;
  /** Why it is not possible – shown as a tooltip on disabled actions. */
  reason?: string;
  environment?: string;
}

export interface Access {
  /** A change on the connection: the role must allow it and nothing may be read-only. */
  write(action: GuardedAction): WriteAccess;
  /** A guarded read (definitions export): only the role counts. */
  read(action: GuardedAction): WriteAccess;
}

function roleRefusal(conn: ConnectionSummary, action: GuardedAction): string | undefined {
  if (conn.role === undefined || allows(conn.role, action)) {
    return undefined;
  }
  return `Your role here is ${conn.role}; this needs ${ACTION_ROLE[action]}`;
}

/** What the signed-in user may do on a connection. The server enforces the same rules. */
export function useAccess(connId: string | undefined): Access {
  const meta = useMeta();
  const connections = useConnections();
  const conn = connections.data?.find((c) => c.id === connId);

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

/** Whether `action` is allowed on the connection right now. */
export function useWriteAccess(connId: string | undefined, action: GuardedAction): WriteAccess {
  return useAccess(connId).write(action);
}
