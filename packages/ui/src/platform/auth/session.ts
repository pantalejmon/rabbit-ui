import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { authApi } from './auth.api';

const SESSION_ROOT = 'auth';
export const SESSION_KEY = [SESSION_ROOT, 'session'] as const;

/** Who is signed in. Public on the server, so it answers before anyone signs in. */
export const useSession = () =>
  useQuery({ queryKey: SESSION_KEY, queryFn: authApi.session, staleTime: Infinity });

/**
 * After signing in or out: drops everything cached for the previous user and stores the new
 * session. The session query itself stays in the cache – removing it would detach its observers.
 */
export function replaceSession(queryClient: QueryClient, info: SessionInfo): void {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_ROOT });
  queryClient.setQueryData(SESSION_KEY, info);
}
