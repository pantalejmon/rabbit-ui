import { useQuery } from '@tanstack/react-query';
import { authApi } from './auth.api';
import { SESSION_KEY } from './session.logic';
import type { UseQueryResult } from '@tanstack/react-query';
import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';

/** Who is signed in. Public on the server, so it answers before anyone signs in. */
export const useSession = (): UseQueryResult<SessionInfo> =>
  useQuery({ queryKey: SESSION_KEY, queryFn: authApi.session, staleTime: Infinity });
