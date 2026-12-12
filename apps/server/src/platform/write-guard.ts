import {
  ACTION_ROLE,
  allows,
  roleFor,
  type AccessPolicy,
  type GuardedAction,
  type Role,
} from '@rabbit-ui/core/platform/access';
import type { AuditLog } from './audit-log.js';
import type { Caller } from './auth/caller.js';
import { AppError } from './http/app-error.js';

export interface WriteGuardOptions {
  /** Global switch from the server config. */
  serverReadOnly: boolean;
  /** Per-connection read-only flag. */
  isConnectionReadOnly: (connId: string) => boolean;
  access: AccessPolicy;
  audit: AuditLog;
}

/** The object a write changes, where it has one – recorded in the audit log, secrets masked. */
export interface AuditChange {
  before?: unknown;
  after?: unknown;
}

/**
 * Every guarded action goes through here: writes through `write`, which enforces the caller's
 * role and the read-only flags server-side (the UI only mirrors them) and records it in the audit
 * log;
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

  async write<TResult>(
    caller: Caller,
    connId: string,
    action: GuardedAction,
    target: Record<string, unknown>,
    fn: () => Promise<TResult>,
    change: AuditChange = {},
  ): Promise<TResult> {
    this.assertWritable(caller, connId, action);
    const started = Date.now();
    const record = (outcome: { ok: true } | { ok: false; error: string }) =>
      this.options.audit.record({
        at: new Date(started).toISOString(),
        user: caller.principal.name,
        connection: connId,
        ...(typeof target.vhost === 'string' && { vhost: target.vhost }),
        action,
        target,
        ...outcome,
        ms: Date.now() - started,
        ...change,
      });
    try {
      const result = await fn();
      record({ ok: true });
      return result;
    } catch (error) {
      record({ ok: false, error: (error as Error).message });
      throw error;
    }
  }
}
