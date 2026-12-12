import type { Principal } from './session-store.dto.js';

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

declare module 'fastify' {
  interface FastifyRequest {
    caller: Caller;
  }
}
