import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, UserRound } from 'lucide-react';
import { authApi } from './auth.api';
import { replaceSession } from './session.logic';
import { useSession } from './useSession';
import type { JSX } from 'react';

/**
 * Who is signed in and a way out. Renders nothing in mode `none`, nor in the desktop app, whose
 * window is signed in for as long as it is open.
 */
export function UserMenu(): JSX.Element | null {
  const queryClient = useQueryClient();
  const session = useSession();
  const logout = useMutation({
    mutationFn: authApi.logout,
    onSuccess: (signedOut) => replaceSession(queryClient, signedOut),
  });
  const user = session.data?.user;
  if (!user || session.data?.mode === 'desktop') {
    return null;
  }
  return (
    <div className="user-menu">
      <UserRound aria-hidden />
      <span className="user-menu__name" title={`Signed in as ${user.name}`}>
        {user.name}
      </span>
      <button
        className="btn btn--ghost btn--icon"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut />
      </button>
    </div>
  );
}
