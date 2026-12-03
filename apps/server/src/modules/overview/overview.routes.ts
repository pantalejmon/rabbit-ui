import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

const VHOST_COLUMNS = [
  'name',
  'description',
  'tags',
  'messages',
  'messages_ready',
  'messages_unacknowledged',
  'default_queue_type',
  'cluster_state',
];

const vhostQuery = z.object({ vhost: z.string().optional() });
const objectQuery = z.object({ vhost: z.string(), name: z.string() });

type ByConnection = { Params: { id: string }; Querystring: Record<string, string | undefined> };

/** Read-only pass-through of broker resources used by the overview and the editors' pickers. */
export function registerOverviewRoutes(app: FastifyInstance, registry: ConnectionRegistry): void {
  const vhostOf = (query: unknown) => parse(vhostQuery, query).vhost || undefined;

  app.get<ByConnection>('/api/connections/:id/overview', async (req) =>
    registry.client(req.params.id, req.caller).overview(),
  );
  app.get<ByConnection>('/api/connections/:id/nodes', async (req) =>
    registry.client(req.params.id, req.caller).nodes(),
  );
  app.get<ByConnection>('/api/connections/:id/vhosts', async (req) =>
    registry.client(req.params.id, req.caller).vhosts({ columns: VHOST_COLUMNS }),
  );
  app.get<ByConnection>('/api/connections/:id/exchanges', async (req) =>
    registry.client(req.params.id, req.caller).exchanges(vhostOf(req.query)),
  );
  app.get<ByConnection>('/api/connections/:id/queues', async (req) =>
    registry.client(req.params.id, req.caller).queues(vhostOf(req.query)),
  );
  app.get<ByConnection>('/api/connections/:id/bindings', async (req) =>
    registry.client(req.params.id, req.caller).bindings(vhostOf(req.query)),
  );

  app.get<ByConnection>('/api/connections/:id/queue', async (req) => {
    const q = parse(objectQuery, req.query);
    return registry.client(req.params.id, req.caller).queue(q.vhost, q.name);
  });
  app.get<ByConnection>('/api/connections/:id/exchange', async (req) => {
    const q = parse(objectQuery, req.query);
    return registry.client(req.params.id, req.caller).exchange(q.vhost, q.name);
  });
}
