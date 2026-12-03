/** How users sign in to rabbit-ui. `none` is only allowed on a loopback address. */
export type AuthMode = 'none' | 'basic';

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
}

export interface LoginRequest {
  username: string;
  password: string;
}

/** Header that carries the session's CSRF token. */
export const CSRF_HEADER = 'x-csrf-token';
