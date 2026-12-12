import { useSearch } from 'wouter';
import { LogIn } from 'lucide-react';
import {
  AUTH_ERROR_PARAM,
  OIDC_START_PATH,
} from '@rabbit-ui/core/platform/auth-contract.constants';
import type { OidcFailure } from '@rabbit-ui/core/platform/auth-contract.dto';
import { AuthCardHeader } from './AuthCardHeader';
import type { JSX } from 'react';

const FAILURE_TEXT: Record<OidcFailure, (provider: string) => string> = {
  denied: () =>
    'Your account may not use rabbit-ui. Ask an administrator to add you to an allowed group.',
  expired: () => 'The sign-in took too long or began in another browser. Try again.',
  failed: (provider) =>
    `Signing in with ${provider} did not work. Try again; if it keeps failing, the rabbit-ui server log says why.`,
};

const isFailure = (value: string | null): value is OidcFailure =>
  value !== null && value in FAILURE_TEXT;

/** `oidc`: a link to the provider. It is a plain navigation – the provider's page takes over. */
export function OidcSignIn({ providerName }: { providerName: string }): JSX.Element {
  const search = new URLSearchParams(useSearch());
  const failure = search.get(AUTH_ERROR_PARAM);
  search.delete(AUTH_ERROR_PARAM);
  const rest = search.toString();
  const returnTo = `${window.location.pathname}${rest ? `?${rest}` : ''}`;

  return (
    <div className="auth-card">
      <AuthCardHeader />
      {isFailure(failure) && (
        <p className="field__error" role="alert">
          {FAILURE_TEXT[failure](providerName)}
        </p>
      )}
      <a
        className="btn btn--primary auth-card__submit"
        href={`${OIDC_START_PATH}?returnTo=${encodeURIComponent(returnTo)}`}
      >
        <LogIn /> Sign in with {providerName}
      </a>
    </div>
  );
}
