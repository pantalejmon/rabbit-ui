import type { PublishBody } from '../management/resources.js';
import type { ApiProblem } from '../platform/api-problem.js';
import type { PeekedMessage, PeekMode } from './peek.js';

/** Most messages one publish request may carry. */
export const MAX_PUBLISH_BATCH = 1000;
/** Most messages one peek may fetch. */
export const MAX_PEEK_COUNT = 100;
/** Payload bytes returned per peeked message unless the caller asks for fewer. */
export const DEFAULT_PEEK_TRUNCATE_BYTES = 50_000;

export interface PublishRequest {
  vhost: string;
  /** Empty = the default exchange. */
  exchange: string;
  /** Already rendered: templates are filled in by the client, one entry per message. */
  messages: PublishBody[];
}

export interface PublishResult {
  published: number;
  routed: number;
  /** Positions (0-based) of messages no queue received. */
  unrouted: number[];
  /** Set when publishing stopped early; messages before `index` were published. */
  failed?: { index: number; problem: ApiProblem };
}

export interface PeekRequest {
  vhost: string;
  queue: string;
  count: number;
  mode: PeekMode;
  truncateBytes?: number;
}

export interface PeekResult {
  messages: PeekedMessage[];
}
