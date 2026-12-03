import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, UserRound } from 'lucide-react';
import { authApi } from './auth.api';
import { replaceSession, useSession } from './session';

/** Who is signed in and a way out. Renders nothing in mode `none`. */
export function UserMenu() {
  const queryClient = useQueryClient();
  const session = useSession();
  const logout = useMutation({
    mutationFn: authApi.logout,
    onSuccess: () => replaceSession(queryClient, { mode: session.data?.mode ?? 'none' }),
  });
  const user = session.data?.user;
  if (!user) {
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
