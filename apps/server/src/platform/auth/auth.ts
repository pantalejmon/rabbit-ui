import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CSRF_HEADER, type SessionInfo } from '@rabbit-ui/core/platform/auth-contract';
import type { AuthConfig } from '../config/auth-config.js';
import { AppError } from '../http/app-error.js';
import { readCookie, setCookie } from '../http/cookies.js';
import { parse } from '../http/validation.js';
import { PasswordLogin } from './password-login.js';
import { SessionStore, type Session } from './session-store.js';
import { StaticUsers } from './static-users.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Reachable without signing in. Every other `/api/` route needs a session. */
    public?: boolean;
  }
}

type SessionAuthConfig = Exclude<AuthConfig, { mode: 'none' }>;

const SESSION_COOKIE = 'rabbit_ui_session';
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_HOUR = 3600;
const MAX_SESSIONS = 10_000;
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
  const store = new SessionStore({
    idleMs: auth.session.idleTimeoutMinutes * MS_PER_MINUTE,
    maxAgeMs: auth.session.maxAgeHours * SECONDS_PER_HOUR * 1000,
    maxSessions: MAX_SESSIONS,
  });
  guardApi(app, store);
  registerSessionRoutes(app, auth, store, new PasswordLogin(new StaticUsers(auth.users)));
}

const sessionOf = (req: FastifyRequest, store: SessionStore): Session | undefined => {
  const id = readCookie(req, SESSION_COOKIE);
  return id ? store.get(id) : undefined;
};

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Every `/api/` route not marked public needs a session, and every request that may change
 * something its CSRF token. Decided by the matched route, so no spelling of a URL gets around it.
 */
function guardApi(app: FastifyInstance, store: SessionStore): void {
  app.addHook('onRequest', async (req) => {
    const route = req.routeOptions;
    if (!route.url?.startsWith('/api/') || route.config.public) {
      return;
    }
    const session = sessionOf(req, store);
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

function registerSessionRoutes(
  app: FastifyInstance,
  auth: SessionAuthConfig,
  store: SessionStore,
  passwords: PasswordLogin,
): void {
  const secure = (req: FastifyRequest) =>
    auth.session.secureCookie === 'always' ||
    (auth.session.secureCookie === 'auto' && req.protocol === 'https');
  const info = (session: Session | undefined): SessionInfo =>
    session
      ? { mode: auth.mode, user: { name: session.principal.name }, csrfToken: session.csrfToken }
      : { mode: auth.mode };
  const forget = (req: FastifyRequest) => {
    const id = readCookie(req, SESSION_COOKIE);
    if (id) {
      store.delete(id);
    }
  };

  app.get('/api/auth/session', { config: { public: true } }, async (req) =>
    info(sessionOf(req, store)),
  );

  app.post('/api/auth/login', { config: { public: true } }, async (req, reply) => {
    const { username, password } = parse(loginBody, req.body);
    let principal;
    try {
      principal = await passwords.login(username, password, req.ip);
    } catch (e) {
      req.log.info({ username, reason: (e as Error).message }, 'sign-in refused');
      throw e;
    }
    forget(req); // a fresh id on every sign-in: no session fixation
    const session = store.create(principal);
    setCookie(reply, SESSION_COOKIE, session.id, {
      secure: secure(req),
      maxAgeSeconds: auth.session.maxAgeHours * SECONDS_PER_HOUR,
    });
    req.log.info({ username: principal.name }, 'signed in');
    return info(session);
  });

  app.post('/api/auth/logout', async (req, reply) => {
    forget(req);
    setCookie(reply, SESSION_COOKIE, '', { secure: secure(req), maxAgeSeconds: 0 });
    return reply.code(204).send();
  });
}
