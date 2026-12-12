import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract.dto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { openEventStream } from '../../platform/http/sse.util.js';
import { parse } from '../../platform/http/validation.util.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import { ClientLayerSource } from './client-layer.source.js';
import type { TopologyHub } from './topology.hub.js';

const topologyQuery = z.object({
  vhost: z.string({ error: 'vhost is required' }),
  interval: z.coerce.number().int().positive().optional(),
});

type ByConnection = { Params: { id: string }; Querystring: Record<string, string | undefined> };

export function registerTopologyRoutes(
  app: FastifyInstance,
  registry: ConnectionRegistry,
  hub: TopologyHub,
): void {
  const clientLayers = new ClientLayerSource(registry);
  app.get<ByConnection>('/api/connections/:id/topology', async (req) => {
    const query = parse(topologyQuery, req.query);
    return hub.fetch(req.caller, req.params.id, query.vhost);
  });

  /** The clients layer (docs/topology.md#clients) – read on demand, not part of the live feed. */
  app.get<ByConnection>('/api/connections/:id/topology/clients', async (req) => {
    const query = parse(topologyQuery, req.query);
    return clientLayers.read(req.caller, req.params.id, query.vhost);
  });

  /** Server-sent events: `topology` when the structure changes, `stats` otherwise. */
  app.get<ByConnection>('/api/connections/:id/topology/stream', (req, reply) => {
    const query = parse(topologyQuery, req.query);
    const connId = req.params.id;
    registry.get(connId); // unknown connection → 404 before switching to a stream
    // the hub may send the current topology at once, so the stream opens first
    const stream = openEventStream(req, reply);
    const unsubscribe = hub.subscribe(
      req.caller,
      connId,
      query.vhost,
      query.interval,
      (event: TopologyStreamEvent) => stream.send(event.type, event),
    );
    stream.onClose(unsubscribe);
  });
}
