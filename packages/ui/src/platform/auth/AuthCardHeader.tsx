import type { ReactNode } from 'react';
import { Logo } from '@platform/ui/Logo';
import type { JSX } from 'react';

const LOGO_SIZE_PX = 32;

/** Logo and heading shared by every sign-in variant. */
export function AuthCardHeader({ children }: { children?: ReactNode }): JSX.Element {
  return (
    <>
      <div className="auth-card__brand">
        <Logo size={LOGO_SIZE_PX} />
        <span>rabbit-ui</span>
      </div>
      <h1 className="auth-card__title">Sign in</h1>
      {children}
    </>
  );
}
