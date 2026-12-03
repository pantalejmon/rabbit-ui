import { createHash } from 'node:crypto';
import type { Principal } from './session-store.js';

/** The RabbitMQ user a request acts as, in `auth.mode: rabbitmq`. Kept in server memory only. */
export interface BrokerLogin {
  username: string;
  password: string;
}

/**
 * Who a request comes from. Services take it explicitly so every broker call says whose
 * credentials it uses and every write can be attributed.
 */
export interface Caller {
  principal: Principal;
  /** Set only in `auth.mode: rabbitmq`: broker calls use these instead of the connection's. */
  brokerLogin?: BrokerLogin;
}

/** Requests in `auth.mode: none`, and public routes before anyone signs in. */
export const ANONYMOUS: Caller = { principal: { name: 'anonymous' } };

declare module 'fastify' {
  interface FastifyRequest {
    caller: Caller;
  }
}

/**
 * Whose broker credentials a caller uses, as a cache key: empty for the connection's own, else the
 * user and a hash of the password – a changed password gets fresh clients, and no password is a key.
 */
export function brokerScope(caller: Caller): string {
  const login = caller.brokerLogin;
  if (!login) {
    return '';
  }
  return `${login.username}\0${createHash('sha256').update(login.password).digest('hex')}`;
}
