import { problemOf } from '@platform/api/http.util';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { ReactNode } from 'react';
import { LoginPage } from './LoginPage';
import { useSession } from './useSession';

/** Shows the app to signed-in users (everyone in mode `none`) and the sign-in page to the rest. */
export function AuthGate({ children }: { children: ReactNode }): ReactNode {
  const session = useSession();
  if (session.isPending) {
    return null;
  }
  if (session.isError) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <ProblemNotice problem={problemOf(session.error)} />
          <button className="btn" onClick={() => void session.refetch()}>
            Try again
          </button>
        </div>
      </main>
    );
  }
  if (session.data.mode !== 'none' && !session.data.user) {
    return <LoginPage session={session.data} />;
  }
  return children;
}
