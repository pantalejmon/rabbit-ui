import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CSRF_HEADER, type SessionInfo } from '@rabbit-ui/core/platform/auth-contract';
import type { AuthConfig } from '../config/auth-config.js';
import { ANONYMOUS, type Caller } from './caller.js';
import { AppError } from '../http/app-error.js';
import { parse } from '../http/validation.js';
import { OidcLogin } from './oidc-login.js';
import { registerOidcRoutes } from './oidc.routes.js';
import { PasswordLogin, type PasswordVerifier } from './password-login.js';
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
 * `brokerPasswords` checks passwords in `auth.mode: rabbitmq` – it needs the connections, which
 * live in a module.
 */
export function registerAuth(
  app: FastifyInstance,
  auth: AuthConfig,
  brokerPasswords?: PasswordVerifier,
): void {
  // Fastify forbids object defaults on decorators, so the value lives beside the request.
  const callers = new WeakMap<FastifyRequest, Caller>();
  app.decorateRequest('caller', {
    getter(this: FastifyRequest) {
      return callers.get(this) ?? ANONYMOUS;
    },
    setter(this: FastifyRequest, caller: Caller) {
      callers.set(this, caller);
    },
  });
  if (auth.mode === 'none') {
    app.get('/api/auth/session', { config: { public: true } }, async (): Promise<SessionInfo> => ({
      mode: 'none',
    }));
    return;
  }
  const sessions = new SessionCookies(auth.session);
  guardApi(app, sessions);
  registerSessionRoutes(app, auth, sessions);
  if (auth.mode === 'oidc') {
    registerOidcRoutes(app, sessions, new OidcLogin(auth));
    return;
  }
  const verifier = auth.mode === 'basic' ? new StaticUsers(auth.users) : brokerPasswords;
  if (!verifier) {
    throw new Error('auth.mode rabbitmq needs a broker password check');
  }
  registerPasswordLogin(app, auth, sessions, new PasswordLogin(verifier));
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
    req.caller = session.brokerLogin
      ? { principal: session.principal, brokerLogin: session.brokerLogin }
      : { principal: session.principal };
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
    let caller;
    try {
      caller = await passwords.login(username, password, req.ip);
    } catch (e) {
      req.log.info({ username, reason: (e as Error).message }, 'sign-in refused');
      throw e;
    }
    const session = sessions.begin(req, reply, caller);
    req.log.info({ username: caller.principal.name }, 'signed in');
    return sessionInfo(auth, session);
  });
}
