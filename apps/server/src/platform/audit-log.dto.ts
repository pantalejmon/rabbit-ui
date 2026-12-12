import type { FastifyBaseLogger } from 'fastify';

export interface AuditLogOptions {
  log: FastifyBaseLogger;
  /** JSON Lines, appended; created with mode 0600. */
  file?: string | undefined;
  capacity?: number;
}
