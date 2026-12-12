import { roleFor } from '@rabbit-ui/core/platform/access.logic';
import type { AccessPolicy } from '@rabbit-ui/core/platform/access.dto';
import { CSRF_HEADER } from '@rabbit-ui/core/platform/auth-contract.constants';
import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthConfig } from '../config/auth-config.dto.js';
import { AppError } from '../http/app.error.js';
import { parse } from '../http/validation.util.js';
import type { Caller } from './caller.dto.js';
import { ANONYMOUS } from './caller.logic.js';
import { registerDesktopAuth } from './desktop-auth.routes.js';
import { OidcLogin } from './oidc.login.js';
import { registerOidcRoutes } from './oidc.routes.js';
import type { PasswordVerifier } from './password-login.dto.js';
import { PasswordLogin } from './password.login.js';
import { sameSecret } from './same-secret.util.js';
import { SessionCookies } from './session.cookies.js';
import type { Session } from './session-store.dto.js';
import { StaticUsers } from './static.users.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Reachable without signing in. Every other `/api/` route needs a session. */
    public?: boolean;
  }
}

type SessionAuthConfig = Exclude<AuthConfig, { mode: 'none' | 'desktop' }>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const loginBody = z.object({
  username: z.string().min(1).max(128),
  password: z.string().min(1).max(1024),
});

/**
 * Sign-in, sessions and CSRF protection (docs/configuration.md#authentication). With
 * `auth.mode: none` every request is let through – config loading has already made sure the
 * server then listens on loopback only, or that the operator said a proxy authenticates.
 * In `desktop` the Electron app's own window is the only caller (docs/desktop.md).
 * `brokerPasswords` checks passwords in `auth.mode: rabbitmq` – it needs the connections, which
 * live in a module.
 */
export function registerAuth(
  app: FastifyInstance,
  auth: AuthConfig,
  options: { access: AccessPolicy; brokerPasswords?: PasswordVerifier | undefined },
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
      role: roleFor(options.access, ANONYMOUS.principal),
    }));
    return;
  }
  if (auth.mode === 'desktop') {
    registerDesktopAuth(app, auth, options.access);
    return;
  }
  const sessions = new SessionCookies(auth.session);
  guardApi(app, sessions);
  const info = (session: Session | undefined) => sessionInfo(auth, options.access, session);
  registerSessionRoutes(app, sessions, info);
  if (auth.mode === 'oidc') {
    registerOidcRoutes(app, sessions, new OidcLogin(auth));
    return;
  }
  const verifier = auth.mode === 'basic' ? new StaticUsers(auth.users) : options.brokerPasswords;
  if (!verifier) {
    throw new Error('auth.mode rabbitmq needs a broker password check');
  }
  registerPasswordLogin(app, sessions, info, new PasswordLogin(verifier));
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
      (typeof token !== 'string' || !sameSecret(token, session.csrfToken))
    ) {
      throw new AppError('csrf', 'The request is missing its CSRF token. Reload the page.');
    }
  });
}

function sessionInfo(
  auth: SessionAuthConfig,
  access: AccessPolicy,
  session: Session | undefined,
): SessionInfo {
  const info: SessionInfo = { mode: auth.mode };
  if (auth.mode === 'oidc') {
    info.providerName = auth.providerName;
  }
  if (session) {
    info.user = { name: session.principal.name };
    info.role = roleFor(access, session.principal);
    info.csrfToken = session.csrfToken;
  }
  return info;
}

type InfoFor = (session: Session | undefined) => SessionInfo;

function registerSessionRoutes(
  app: FastifyInstance,
  sessions: SessionCookies,
  info: InfoFor,
): void {
  app.get('/api/auth/session', { config: { public: true } }, async (req) =>
    info(sessions.current(req)),
  );
  app.post('/api/auth/logout', async (req, reply): Promise<SessionInfo> => {
    sessions.end(req, reply);
    return info(undefined); // what the sign-in page needs next
  });
}

function registerPasswordLogin(
  app: FastifyInstance,
  sessions: SessionCookies,
  info: InfoFor,
  passwords: PasswordLogin,
): void {
  app.post('/api/auth/login', { config: { public: true } }, async (req, reply) => {
    const { username, password } = parse(loginBody, req.body);
    let caller;
    try {
      caller = await passwords.login(username, password, req.ip);
    } catch (error) {
      req.log.info({ username, reason: (error as Error).message }, 'sign-in refused');
      throw error;
    }
    const session = sessions.begin(req, reply, caller);
    req.log.info({ username: caller.principal.name }, 'signed in');
    return info(session);
  });
}
