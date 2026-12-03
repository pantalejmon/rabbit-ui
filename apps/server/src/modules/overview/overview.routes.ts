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
  const client = (id: string) => registry.client(id);
  const vhostOf = (query: unknown) => parse(vhostQuery, query).vhost || undefined;

  app.get<ByConnection>('/api/connections/:id/overview', async (req) =>
    client(req.params.id).overview(),
  );
  app.get<ByConnection>('/api/connections/:id/nodes', async (req) => client(req.params.id).nodes());
  app.get<ByConnection>('/api/connections/:id/vhosts', async (req) =>
    client(req.params.id).vhosts({ columns: VHOST_COLUMNS }),
  );
  app.get<ByConnection>('/api/connections/:id/exchanges', async (req) =>
    client(req.params.id).exchanges(vhostOf(req.query)),
  );
  app.get<ByConnection>('/api/connections/:id/queues', async (req) =>
    client(req.params.id).queues(vhostOf(req.query)),
  );
  app.get<ByConnection>('/api/connections/:id/bindings', async (req) =>
    client(req.params.id).bindings(vhostOf(req.query)),
  );

  app.get<ByConnection>('/api/connections/:id/queue', async (req) => {
    const q = parse(objectQuery, req.query);
    return client(req.params.id).queue(q.vhost, q.name);
  });
  app.get<ByConnection>('/api/connections/:id/exchange', async (req) => {
    const q = parse(objectQuery, req.query);
    return client(req.params.id).exchange(q.vhost, q.name);
  });
}
