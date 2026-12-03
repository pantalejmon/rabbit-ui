import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../platform/http/validation.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';
import type { TopologyHub } from './topology-hub.js';

const SSE_HEARTBEAT_MS = 15_000;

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
  app.get<ByConnection>('/api/connections/:id/topology', async (req) => {
    const q = parse(topologyQuery, req.query);
    return hub.fetch(req.params.id, q.vhost);
  });

  /** Server-sent events: `topology` when the structure changes, `stats` otherwise. */
  app.get<ByConnection>('/api/connections/:id/topology/stream', (req, reply) => {
    const q = parse(topologyQuery, req.query);
    const connId = req.params.id;
    registry.get(connId); // unknown connection → 404 before switching to a stream
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no', // nginx / ingress: do not buffer
    });
    res.write('retry: 3000\n\n');
    const send = (e: TopologyStreamEvent) => {
      res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    };
    const unsubscribe = hub.subscribe(connId, q.vhost, q.interval, send);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), SSE_HEARTBEAT_MS);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}
