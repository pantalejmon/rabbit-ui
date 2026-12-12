import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';
import { ACTION_ROLE, allows } from '@rabbit-ui/core/platform/access.logic';
import { useAccess } from './useAccess';
import type { WriteAccess } from './write-access.dto';

export function roleRefusal(conn: ConnectionSummary, action: GuardedAction): string | undefined {
  if (conn.role === undefined || allows(conn.role, action)) {
    return undefined;
  }
  return `Your role here is ${conn.role}; this needs ${ACTION_ROLE[action]}`;
}

/** Whether `action` is allowed on the connection right now. */
export function useWriteAccess(connId: string | undefined, action: GuardedAction): WriteAccess {
  return useAccess(connId).write(action);
}
