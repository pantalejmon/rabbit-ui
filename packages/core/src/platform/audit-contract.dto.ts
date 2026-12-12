import type { GuardedAction } from './access.dto.js';

/** One write against a broker, as `GET /api/audit` returns it and the audit file stores it. */
export interface AuditEntry {
  /** ISO 8601, when the write started. */
  at: string;
  user: string;
  connection: string;
  vhost?: string;
  action: GuardedAction;
  /** What was written to: names, and the few settings that identify the change. */
  target: Record<string, unknown>;
  ok: boolean;
  /** Why it failed, when it did. */
  error?: string;
  ms: number;
  /** The object before and after, where the action has one. Passwords are masked. */
  before?: unknown;
  after?: unknown;
}

export interface AuditPage {
  /** Newest first. */
  entries: AuditEntry[];
  /** How many entries the server keeps in memory; older ones are only in the log or file. */
  capacity: number;
}
