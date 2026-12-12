import { createHash } from 'node:crypto';
import type { Caller } from './caller.dto.js';

/** Requests in `auth.mode: none`, and public routes before anyone signs in. */
export const ANONYMOUS: Caller = { principal: { name: 'anonymous' } };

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
