import type { ApiProblem } from '../platform/api-problem.dto.js';
import type { NodeStats, Topology } from './model.dto.js';

/** How the server keeps a topology view up to date. */
export interface UpdateSource {
  /** `events`: structure changes come from rabbitmq_event_exchange; `polling`: everything is polled. */
  mode: 'events' | 'polling';
  /** Stats polling interval currently used by the server. */
  intervalMs: number;
  /** Why events are not used, when relevant. */
  note?: string;
  /** Where counts come from (docs/topology.md#prometheus). */
  stats: 'management' | 'prometheus';
  /** Where rates come from: Prometheus has them only from RabbitMQ 4.0. */
  rates: 'management' | 'prometheus';
  /** Why the Prometheus endpoint could not be read – the graph shows management stats meanwhile. */
  statsProblem?: string;
}

/** Messages on `GET /api/connections/:id/topology/stream` (server-sent events, `event:` = `type`). */
export type TopologyStreamEvent =
  | { type: 'topology'; topology: Topology }
  /** Only the nodes whose stats changed since the last event; the others keep theirs. */
  | { type: 'stats'; stats: Record<string, NodeStats>; at: string }
  | { type: 'source'; source: UpdateSource }
  | { type: 'problem'; problem: ApiProblem };
