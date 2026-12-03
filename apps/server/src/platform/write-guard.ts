import type { FastifyBaseLogger } from 'fastify';
import {
  ACTION_ROLE,
  allows,
  roleFor,
  type AccessPolicy,
  type GuardedAction,
  type Role,
} from '@rabbit-ui/core/platform/access';
import type { Caller } from './auth/caller.js';
import { AppError } from './http/app-error.js';

export interface WriteGuardOptions {
  /** Global switch from the server config. */
  serverReadOnly: boolean;
  /** Per-connection read-only flag. */
  isConnectionReadOnly: (connId: string) => boolean;
  access: AccessPolicy;
  log: FastifyBaseLogger;
}

/**
 * Every guarded action goes through here: writes through `write`, which enforces the caller's
 * role and the read-only flags server-side (the UI only mirrors them) and logs one `audit` line;
 * guarded reads through `assertAllowed`.
 */
export class WriteGuard {
  constructor(private readonly options: WriteGuardOptions) {}

  /** The caller's role on `connId`, or for what belongs to no connection. */
  roleOf(caller: Caller, connId?: string): Role {
    return roleFor(this.options.access, caller.principal, connId);
  }

  /** Throws `access_denied` unless the caller's role allows `action` – on `connId`, or globally. */
  assertAllowed(caller: Caller, connId: string | undefined, action: GuardedAction): void {
    const role = this.roleOf(caller, connId);
    if (!allows(role, action)) {
      const where = connId === undefined ? '' : ` on "${connId}"`;
      throw new AppError(
        'access_denied',
        `Your role${where} is ${role}; this needs ${ACTION_ROLE[action]}.`,
      );
    }
  }

  /** The checks `write` makes, for callers that want to fail before doing preparatory work. */
  assertWritable(caller: Caller, connId: string, action: GuardedAction): void {
    this.assertAllowed(caller, connId, action);
    if (this.options.serverReadOnly) {
      throw new AppError('read_only', 'This rabbit-ui server is read-only');
    }
    if (this.options.isConnectionReadOnly(connId)) {
      throw new AppError('read_only', `Connection "${connId}" is read-only`);
    }
  }

  async write<T>(
    caller: Caller,
    connId: string,
    action: GuardedAction,
    target: Record<string, unknown>,
    fn: () => Promise<T>,
  ): Promise<T> {
    this.assertWritable(caller, connId, action);
    const started = Date.now();
    const audit = { user: caller.principal.name, connection: connId, action, target };
    try {
      const result = await fn();
      this.options.log.info(
        { audit: { ...audit, ok: true, ms: Date.now() - started } },
        `audit: ${action}`,
      );
      return result;
    } catch (e) {
      this.options.log.warn(
        { audit: { ...audit, ok: false, error: (e as Error).message } },
        `audit: ${action} failed`,
      );
      throw e;
    }
  }
}
