import type { AccessPolicy } from '@rabbit-ui/core/platform/access.dto';
import type { AuditLog } from './audit.log.js';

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
