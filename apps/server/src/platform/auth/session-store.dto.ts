import type { BrokerLogin } from './caller.dto.js';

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
