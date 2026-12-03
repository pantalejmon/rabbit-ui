import { randomBytes } from 'node:crypto';
import type { BrokerLogin } from './caller.js';

const ID_BYTES = 32;

export interface Principal {
  name: string;
  /** OIDC groups, static users' groups or RabbitMQ tags – for `access.rules[].groups`. */
  groups?: readonly string[] | undefined;
}

export interface Session {
  readonly id: string;
  readonly csrfToken: string;
  readonly principal: Principal;
  readonly brokerLogin?: BrokerLogin;
  readonly createdAt: number;
  lastSeenAt: number;
}

export interface SessionStoreOptions {
  idleMs: number;
  maxAgeMs: number;
  /** Oldest sessions are dropped beyond this – memory stays bounded whatever clients do. */
  maxSessions: number;
  now?: () => number;
}

/**
 * Sessions in memory: a restart signs everyone out, and several replicas need sticky sessions
 * (docs/configuration.md). In exchange a session can be revoked at once – sign-out is real.
 */
export class SessionStore {
  /** Insertion order is creation order, so the first entry is the oldest. */
  private readonly sessions = new Map<string, Session>();
  private readonly now: () => number;

  constructor(private readonly options: SessionStoreOptions) {
    this.now = options.now ?? Date.now;
  }

  create(principal: Principal, brokerLogin?: BrokerLogin): Session {
    this.sweep();
    while (this.sessions.size >= this.options.maxSessions) {
      const oldest = this.sessions.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.sessions.delete(oldest);
    }
    const at = this.now();
    const session: Session = {
      id: randomBytes(ID_BYTES).toString('base64url'),
      csrfToken: randomBytes(ID_BYTES).toString('base64url'),
      principal,
      ...(brokerLogin && { brokerLogin }),
      createdAt: at,
      lastSeenAt: at,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  /** The live session for `id`, refreshed; `undefined` when unknown or expired. */
  get(id: string): Session | undefined {
    const session = this.sessions.get(id);
    if (!session) {
      return undefined;
    }
    if (this.expired(session)) {
      this.sessions.delete(id);
      return undefined;
    }
    session.lastSeenAt = this.now();
    return session;
  }

  delete(id: string): void {
    this.sessions.delete(id);
  }

  get size(): number {
    return this.sessions.size;
  }

  private expired(session: Session): boolean {
    const at = this.now();
    return (
      at - session.lastSeenAt > this.options.idleMs ||
      at - session.createdAt > this.options.maxAgeMs
    );
  }

  private sweep(): void {
    for (const [id, session] of this.sessions) {
      if (this.expired(session)) {
        this.sessions.delete(id);
      }
    }
  }
}
