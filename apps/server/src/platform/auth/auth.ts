import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CSRF_HEADER, type SessionInfo } from '@rabbit-ui/core/platform/auth-contract';
import type { AuthConfig } from '../config/auth-config.js';
import { AppError } from '../http/app-error.js';
import { parse } from '../http/validation.js';
import { OidcLogin } from './oidc-login.js';
import { registerOidcRoutes } from './oidc.routes.js';
import { PasswordLogin } from './password-login.js';
import { SessionCookies } from './session-cookies.js';
import type { Session } from './session-store.js';
import { StaticUsers } from './static-users.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Reachable without signing in. Every other `/api/` route needs a session. */
    public?: boolean;
  }
}

type SessionAuthConfig = Exclude<AuthConfig, { mode: 'none' }>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const loginBody = z.object({
  username: z.string().min(1).max(128),
  password: z.string().min(1).max(1024),
});

/**
 * Sign-in, sessions and CSRF protection (docs/configuration.md#authentication). With
 * `auth.mode: none` every request is let through – config loading has already made sure the
 * server then listens on loopback only, or that the operator said a proxy authenticates.
 */
export function registerAuth(app: FastifyInstance, auth: AuthConfig): void {
  if (auth.mode === 'none') {
    app.get('/api/auth/session', { config: { public: true } }, async (): Promise<SessionInfo> => ({
      mode: 'none',
    }));
    return;
  }
  const sessions = new SessionCookies(auth.session);
  guardApi(app, sessions);
  registerSessionRoutes(app, auth, sessions);
  if (auth.mode === 'basic') {
    registerPasswordLogin(app, auth, sessions, new PasswordLogin(new StaticUsers(auth.users)));
  } else {
    registerOidcRoutes(app, sessions, new OidcLogin(auth));
  }
}

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Every `/api/` route not marked public needs a session, and every request that may change
 * something its CSRF token. Decided by the matched route, so no spelling of a URL gets around it.
 */
function guardApi(app: FastifyInstance, sessions: SessionCookies): void {
  app.addHook('onRequest', async (req) => {
    const route = req.routeOptions;
    if (!route.url?.startsWith('/api/') || route.config.public) {
      return;
    }
    const session = sessions.current(req);
    if (!session) {
      throw new AppError('unauthenticated', 'Sign in to continue.');
    }
    const token = req.headers[CSRF_HEADER];
    if (
      !SAFE_METHODS.has(req.method) &&
      (typeof token !== 'string' || !sameToken(token, session.csrfToken))
    ) {
      throw new AppError('csrf', 'The request is missing its CSRF token. Reload the page.');
    }
  });
}

function sessionInfo(auth: SessionAuthConfig, session: Session | undefined): SessionInfo {
  const info: SessionInfo = { mode: auth.mode };
  if (auth.mode === 'oidc') {
    info.providerName = auth.providerName;
  }
  if (session) {
    info.user = { name: session.principal.name };
    info.csrfToken = session.csrfToken;
  }
  return info;
}

function registerSessionRoutes(
  app: FastifyInstance,
  auth: SessionAuthConfig,
  sessions: SessionCookies,
): void {
  app.get('/api/auth/session', { config: { public: true } }, async (req) =>
    sessionInfo(auth, sessions.current(req)),
  );
  app.post('/api/auth/logout', async (req, reply): Promise<SessionInfo> => {
    sessions.end(req, reply);
    return sessionInfo(auth, undefined); // what the sign-in page needs next
  });
}

function registerPasswordLogin(
  app: FastifyInstance,
  auth: SessionAuthConfig,
  sessions: SessionCookies,
  passwords: PasswordLogin,
): void {
  app.post('/api/auth/login', { config: { public: true } }, async (req, reply) => {
    const { username, password } = parse(loginBody, req.body);
    let principal;
    try {
      principal = await passwords.login(username, password, req.ip);
    } catch (e) {
      req.log.info({ username, reason: (e as Error).message }, 'sign-in refused');
      throw e;
    }
    const session = sessions.begin(req, reply, principal);
    req.log.info({ username: principal.name }, 'signed in');
    return sessionInfo(auth, session);
  });
}
