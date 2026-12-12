import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { DefinitionsService } from './definitions.service.js';

const importBody = z.object({
  vhost: z.string().optional(),
  definitions: z.record(z.string(), z.unknown()),
  /** `kind:key` of the items to import; all when omitted. */
  selected: z.array(z.string()).max(100_000).optional(),
});

export function registerDefinitionsRoutes(
  app: FastifyInstance,
  definitions: DefinitionsService,
): void {
  app.get<{ Params: { id: string }; Querystring: { vhost?: string } }>(
    '/api/connections/:id/definitions',
    async (req) => definitions.export(req.caller, req.params.id, req.query.vhost || undefined),
  );

  app.get<{ Params: { id: string }; Querystring: { vhost?: string } }>(
    '/api/connections/:id/definitions/snapshot',
    async (req) => definitions.snapshot(req.caller, req.params.id, req.query.vhost || undefined),
  );

  app.post<{ Params: { id: string } }>('/api/connections/:id/definitions/preview', async (req) => {
    const body = parse(importBody, req.body);
    return {
      items: await definitions.preview(
        req.caller,
        req.params.id,
        body.definitions as Definitions,
        body.vhost || undefined,
      ),
    };
  });

  app.post<{ Params: { id: string } }>('/api/connections/:id/definitions/import', async (req) => {
    const body = parse(importBody, req.body);
    const imported = await definitions.import(
      req.caller,
      req.params.id,
      body.definitions as Definitions,
      body.vhost || undefined,
      body.selected,
    );
    return { ok: true, imported };
  });
}
