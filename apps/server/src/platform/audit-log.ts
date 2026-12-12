import { closeSync, openSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import type { FastifyBaseLogger } from 'fastify';
import type { AuditEntry } from '@rabbit-ui/core/platform/audit-contract';
import { ConfigError } from './config/config-error.js';

/** Entries kept for the audit page; older ones are only in the log and the file. */
export const AUDIT_MEMORY_ENTRIES = 1000;
const FILE_MODE = 0o600;

export interface AuditLogOptions {
  log: FastifyBaseLogger;
  /** JSON Lines, appended; created with mode 0600. */
  file?: string | undefined;
  capacity?: number;
}

/**
 * Where writes are recorded (docs/editing.md#audit-log): one JSON log line each (stdout, for
 * cluster log collection), the most recent in memory for the audit page, and optionally a file.
 */
export class AuditLog {
  private readonly entries: AuditEntry[] = [];
  /** How many entries `recent` can return. */
  readonly capacity: number;
  /** Appends run one after another, so the file keeps the order of the writes. */
  private appending: Promise<void> = Promise.resolve();

  constructor(private readonly options: AuditLogOptions) {
    this.capacity = options.capacity ?? AUDIT_MEMORY_ENTRIES;
    if (options.file) {
      // Fail at start-up, not at the first write, when the file cannot be written.
      try {
        closeSync(openSync(options.file, 'a', FILE_MODE));
      } catch (error) {
        throw new ConfigError(`Cannot write the audit file: ${(error as Error).message}`);
      }
    }
  }

  record(entry: AuditEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.capacity) {
      this.entries.shift();
    }
    if (entry.ok) {
      this.options.log.info({ audit: entry }, `audit: ${entry.action}`);
    } else {
      this.options.log.warn({ audit: entry }, `audit: ${entry.action} failed`);
    }
    const file = this.options.file;
    if (file) {
      this.appending = this.appending
        .then(() => appendFile(file, `${JSON.stringify(entry)}\n`, { mode: FILE_MODE }))
        .catch((error: unknown) => {
          // The write itself already happened; losing the file line must not fail it.
          this.options.log.error({ err: error, audit: entry }, 'audit: cannot append to the file');
        });
    }
  }

  /** The most recent entries, newest first. */
  recent(limit = this.capacity): AuditEntry[] {
    return this.entries.slice(-limit).reverse();
  }

  /** Resolves once every entry recorded so far is in the file. */
  flushed(): Promise<void> {
    return this.appending;
  }
}
