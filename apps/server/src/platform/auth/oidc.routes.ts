import type { FastifyInstance } from 'fastify';
import {
  AUTH_ERROR_PARAM,
  OIDC_START_PATH,
} from '@rabbit-ui/core/platform/auth-contract.constants';
import type { OidcFailure } from '@rabbit-ui/core/platform/auth-contract.dto';
import { readCookie, setCookie } from '../http/cookie.util.js';
import { FLOW_TTL_MS, OIDC_CALLBACK_PATH, type OidcLogin } from './oidc.login.js';
import type { SessionCookies } from './session.cookies.js';

const FLOW_COOKIE = 'rabbit_ui_oidc_flow';
const FLOW_COOKIE_MAX_AGE_SECONDS = FLOW_TTL_MS / 1000;

const signInPage = (failure: OidcFailure) => `/?${AUTH_ERROR_PARAM}=${failure}`;

/** Browser redirects of the OIDC sign-in: to the provider and back. Both are top-level GETs. */
export function registerOidcRoutes(
  app: FastifyInstance,
  sessions: SessionCookies,
  oidc: OidcLogin,
): void {
  app.get<{ Querystring: { returnTo?: unknown } }>(
    OIDC_START_PATH,
    { config: { public: true } },
    async (req, reply) => {
      let started;
      try {
        started = await oidc.start(req.query.returnTo);
      } catch (error) {
        req.log.error({ err: error }, 'cannot reach the OIDC provider');
        return reply.redirect(signInPage('failed'));
      }
      setCookie(reply, FLOW_COOKIE, started.flowId, {
        secure: sessions.secure(req),
        maxAgeSeconds: FLOW_COOKIE_MAX_AGE_SECONDS,
      });
      return reply.redirect(started.url.href);
    },
  );

  app.get(OIDC_CALLBACK_PATH, { config: { public: true } }, async (req, reply) => {
    const flowId = readCookie(req, FLOW_COOKIE);
    setCookie(reply, FLOW_COOKIE, '', { secure: sessions.secure(req), maxAgeSeconds: 0 });
    const queryStart = req.url.indexOf('?');
    const result = await oidc.finish(flowId, queryStart < 0 ? '' : req.url.slice(queryStart));
    if (!result.ok) {
      req.log.warn({ failure: result.failure, detail: result.detail }, 'OIDC sign-in refused');
      return reply.redirect(signInPage(result.failure));
    }
    sessions.begin(req, reply, { principal: result.principal });
    req.log.info({ username: result.principal.name }, 'signed in');
    return reply.redirect(result.returnTo);
  });
}
