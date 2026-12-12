import type { AuditPage } from '@rabbit-ui/core/platform/audit-contract.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLog } from '../../platform/audit.log.js';
import { parse } from '../../platform/http/validation.util.js';
import type { WriteGuard } from '../../platform/write.guard.js';

const auditQuery = z.object({ limit: z.coerce.number().int().min(1).optional() });

/** `GET /api/audit` – the most recent writes, for admins of all connections. */
export function registerAuditRoutes(
  app: FastifyInstance,
  audit: AuditLog,
  guard: WriteGuard,
): void {
  app.get('/api/audit', async (req): Promise<AuditPage> => {
    // Entries name every connection, so a role on some of them is not enough.
    guard.assertAllowed(req.caller, undefined, 'audit.read');
    const { limit } = parse(auditQuery, req.query);
    return { entries: audit.recent(limit), capacity: audit.capacity };
  });
}
