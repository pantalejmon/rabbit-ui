import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { OidcSignIn } from './OidcSignIn';
import { PasswordSignIn } from './PasswordSignIn';
import type { JSX } from 'react';

/** The sign-in card; what it holds depends on the server's auth mode. */
export function LoginPage({ session }: { session: SessionInfo }): JSX.Element {
  return (
    <main className="auth-page">
      {session.mode === 'oidc' ? (
        <OidcSignIn providerName={session.providerName ?? 'single sign-on'} />
      ) : (
        <PasswordSignIn brokerAccount={session.mode === 'rabbitmq'} />
      )}
    </main>
  );
}
