import type { Role } from './access.js';

/**
 * How users sign in to rabbit-ui. `none` is only allowed on a loopback address; `desktop` is the
 * Electron app, whose window is signed in from the start.
 */
export type AuthMode = 'none' | 'basic' | 'oidc' | 'rabbitmq' | 'desktop';

/** Who is signed in, as the UI shows it. */
export interface SessionUser {
  name: string;
}

/** `GET /api/auth/session` – public, so the UI can decide between the app and the sign-in page. */
export interface SessionInfo {
  mode: AuthMode;
  /** Absent when nobody is signed in (and always in `none`, where nobody needs to). */
  user?: SessionUser;
  /** Sent back in the `x-csrf-token` header on every request that is not a GET. */
  csrfToken?: string;
  /** `oidc`: the identity provider's name, for the sign-in button. */
  providerName?: string;
  /**
   * The caller's role for what belongs to no connection (connection settings); per connection
   * it is on each `ConnectionSummary`. Absent while nobody is signed in.
   */
  role?: Role;
}

/** `oidc`: the browser goes here to sign in, with `?returnTo=<path>`. */
export const OIDC_START_PATH = '/api/auth/oidc/start';

/** `oidc`: why signing in did not work, passed back to the sign-in page as `?authError=`. */
export type OidcFailure = 'denied' | 'expired' | 'failed';
export const AUTH_ERROR_PARAM = 'authError';

export interface LoginRequest {
  username: string;
  password: string;
}

/** Header that carries the session's CSRF token. */
export const CSRF_HEADER = 'x-csrf-token';
