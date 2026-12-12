import { allows } from '@rabbit-ui/core/platform/access.logic';
import type { RequestLogPage } from '@rabbit-ui/core/platform/requests-contract.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { runAs } from './call-origin.util.js';
import { parse } from './http/validation.util.js';
import { type RequestLog } from './request.log.js';
import type { WriteGuard } from './write.guard.js';

const MAX_CONNECTION_ID_CHARS = 200;

const requestsQuery = z.object({
  errors: z.enum(['true', 'false']).optional(),
  connection: z.string().max(MAX_CONNECTION_ID_CHARS).optional(),
});

/**
 * Attributes every broker call a request causes to the user making it, and serves
 * `GET /api/requests` – the calls the caller may see (docs/navigation.md#requests).
 */
export function registerRequestLog(app: FastifyInstance, log: RequestLog, guard: WriteGuard): void {
  // after the auth hook, which sets `req.caller`; `done` inside the context carries it on
  app.addHook('preHandler', (req, _reply, done) => {
    runAs({ by: req.caller.principal.name }, done);
  });

  app.get('/api/requests', async (req): Promise<RequestLogPage> => {
    const query = parse(requestsQuery, req.query);
    const entries = log.visibleTo(
      {
        name: req.caller.principal.name,
        brokerUser: req.caller.brokerLogin?.username,
        // calls name every connection, as the audit log does: the same role reads them all
        seesAll: allows(guard.roleOf(req.caller), 'audit.read'),
      },
      { errorsOnly: query.errors === 'true', connectionId: query.connection },
    );
    return { entries, capacity: log.capacity };
  });
}
