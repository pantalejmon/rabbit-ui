import type { ApiProblem } from '../platform/api-problem.js';
import type { NodeStats, Topology } from './model.js';

/** How the server keeps a topology view up to date. */
export interface UpdateSource {
  /** `events`: structure changes come from rabbitmq_event_exchange; `polling`: everything is polled. */
  mode: 'events' | 'polling';
  /** Stats polling interval currently used by the server. */
  intervalMs: number;
  /** Why events are not used, when relevant. */
  note?: string;
}

/** Messages on `GET /api/connections/:id/topology/stream` (server-sent events, `event:` = `type`). */
export type TopologyStreamEvent =
  | { type: 'topology'; topology: Topology }
  | { type: 'stats'; stats: Record<string, NodeStats>; at: string }
  | { type: 'source'; source: UpdateSource }
  | { type: 'problem'; problem: ApiProblem };
