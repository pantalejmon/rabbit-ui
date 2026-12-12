import type { FastifyInstance } from 'fastify';
import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { roleFor } from '@rabbit-ui/core/platform/access.logic';
import type { AccessPolicy } from '@rabbit-ui/core/platform/access.dto';
import { AppError } from '../http/app.error.js';
import { sameSecret } from './same-secret.util.js';
import type { DesktopAuthConfig } from '../config/auth-config.dto.js';

const BEARER_PREFIX = 'Bearer ';

/**
 * `auth.mode: desktop` – the Electron app starts the server on a random loopback port and adds
 * `Authorization: Bearer <token>` to every request its window makes (docs/desktop.md). Other
 * processes on the machine and web pages in a browser do not know the token, so they get 401.
 * No CSRF token: a browser never adds this header by itself, so a forged request cannot carry it.
 */
export function registerDesktopAuth(
  app: FastifyInstance,
  auth: DesktopAuthConfig,
  access: AccessPolicy,
): void {
  const principal = { name: auth.user };
  app.addHook('onRequest', async (req) => {
    const route = req.routeOptions;
    if (!route.url?.startsWith('/api/') || route.config.public) {
      return;
    }
    const header = req.headers.authorization;
    if (
      typeof header !== 'string' ||
      !header.startsWith(BEARER_PREFIX) ||
      !sameSecret(header.slice(BEARER_PREFIX.length), auth.token)
    ) {
      throw new AppError(
        'unauthenticated',
        'Only the rabbit-ui desktop window may use this server.',
      );
    }
    req.caller = { principal };
  });
  app.get('/api/auth/session', { config: { public: true } }, async (): Promise<SessionInfo> => ({
    mode: 'desktop',
    user: { name: auth.user },
    role: roleFor(access, principal),
  }));
}
