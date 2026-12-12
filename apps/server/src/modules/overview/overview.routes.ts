import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import { attentionOf } from '@rabbit-ui/core/overview/attention.logic';
import type { Attention } from '@rabbit-ui/core/overview/attention.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.util.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';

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

/** What the attention list reads of each queue – all vhosts, so keep it small. */
const ATTENTION_QUEUE_COLUMNS = ['name', 'vhost', 'type', 'state', 'messages_ready', 'consumers'];

/** Shovels and federation are optional: missing plugins and user tags mean "nothing to show". */
const unlessUnavailable = <TResult>(promise: Promise<TResult>): Promise<TResult | undefined> =>
  promise.catch((error: unknown) => {
    if (
      isManagementApiError(error) &&
      (error.kind === 'forbidden' || error.kind === 'unauthorized' || error.kind === 'not_found')
    ) {
      return undefined;
    }
    throw error;
  });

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

  /** Queues piling up or down, failed shovels and federation links – worst first, a few each. */
  app.get<ByConnection>('/api/connections/:id/attention', async (req): Promise<Attention> => {
    const managementClient = registry.client(req.params.id, req.caller);
    const [queues, shovels, federationLinks] = await Promise.all([
      managementClient.queues(undefined, { columns: ATTENTION_QUEUE_COLUMNS }),
      unlessUnavailable(managementClient.shovels()),
      unlessUnavailable(managementClient.federationLinks()),
    ]);
    return attentionOf({ queues, shovels, federationLinks });
  });

  app.get<ByConnection>('/api/connections/:id/queue', async (req) => {
    const query = parse(objectQuery, req.query);
    return registry.client(req.params.id, req.caller).queue(query.vhost, query.name);
  });
  app.get<ByConnection>('/api/connections/:id/exchange', async (req) => {
    const query = parse(objectQuery, req.query);
    return registry.client(req.params.id, req.caller).exchange(query.vhost, query.name);
  });
}
