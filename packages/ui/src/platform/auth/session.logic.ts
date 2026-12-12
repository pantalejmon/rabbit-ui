import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { type QueryClient } from '@tanstack/react-query';

const SESSION_ROOT = 'auth';
export const SESSION_KEY = [SESSION_ROOT, 'session'] as const;

/**
 * After signing in or out: drops everything cached for the previous user and stores the new
 * session. The session query itself stays in the cache – removing it would detach its observers.
 */
export function replaceSession(queryClient: QueryClient, info: SessionInfo): void {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_ROOT });
  queryClient.setQueryData(SESSION_KEY, info);
}
