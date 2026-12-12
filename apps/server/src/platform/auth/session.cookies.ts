import type { FastifyReply, FastifyRequest } from 'fastify';
import { readCookie, setCookie } from '../http/cookie.util.js';
import { SessionStore } from './session.store.js';
import type { SessionConfig } from '../config/auth-config.dto.js';
import type { Caller } from './caller.dto.js';
import type { Session } from './session-store.dto.js';

const SESSION_COOKIE = 'rabbit_ui_session';
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_HOUR = 3600;
const MAX_SESSIONS = 10_000;

/** Sessions as the browser sees them: the store plus the cookie that points into it. */
export class SessionCookies {
  private readonly store: SessionStore;

  constructor(private readonly config: SessionConfig) {
    this.store = new SessionStore({
      idleMs: config.idleTimeoutMinutes * MS_PER_MINUTE,
      maxAgeMs: config.maxAgeHours * SECONDS_PER_HOUR * 1000,
      maxSessions: MAX_SESSIONS,
    });
  }

  current(req: FastifyRequest): Session | undefined {
    const id = readCookie(req, SESSION_COOKIE);
    return id ? this.store.get(id) : undefined;
  }

  /** `auto`: Secure when the request came over HTTPS (behind a proxy: needs `trustProxy`). */
  secure(req: FastifyRequest): boolean {
    return (
      this.config.secureCookie === 'always' ||
      (this.config.secureCookie === 'auto' && req.protocol === 'https')
    );
  }

  /** Starts a session for `caller` under a fresh id – the old one, if any, ends: no fixation. */
  begin(req: FastifyRequest, reply: FastifyReply, caller: Caller): Session {
    this.forget(req);
    const session = this.store.create(caller.principal, caller.brokerLogin);
    setCookie(reply, SESSION_COOKIE, session.id, {
      secure: this.secure(req),
      maxAgeSeconds: this.config.maxAgeHours * SECONDS_PER_HOUR,
    });
    return session;
  }

  end(req: FastifyRequest, reply: FastifyReply): void {
    this.forget(req);
    setCookie(reply, SESSION_COOKIE, '', { secure: this.secure(req), maxAgeSeconds: 0 });
  }

  private forget(req: FastifyRequest): void {
    const id = readCookie(req, SESSION_COOKIE);
    if (id) {
      this.store.delete(id);
    }
  }
}
