import type { PublishBody } from '../management/resources.js';
import type { ApiProblem } from '../platform/api-problem.js';
import type { MoveDestination } from './move.js';
import type { PeekedMessage, PeekMode } from './peek.js';
import type { StreamFilter, StreamMessage, StreamOffset } from './stream.js';

/** Most messages one publish request may carry. */
export const MAX_PUBLISH_BATCH = 1000;
/** Most messages one peek may fetch. */
export const MAX_PEEK_COUNT = 100;
/** Payload bytes returned per peeked message unless the caller asks for fewer. */
export const DEFAULT_PEEK_TRUNCATE_BYTES = 50_000;
/** Most messages one stream read returns. */
export const MAX_STREAM_READ_COUNT = 100;
/** Most messages one stream read looks at while filtering, so a filter never scans forever. */
export const MAX_STREAM_SCAN = 10_000;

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

export interface StreamReadRequest {
  vhost: string;
  queue: string;
  offset: StreamOffset;
  count: number;
  filter?: StreamFilter;
}

/** Why a read stopped: enough matches, no more messages, the scan limit or the time limit. */
export type StreamReadStop = 'count' | 'end' | 'scan-limit' | 'time-limit';

export interface StreamReadResult {
  messages: StreamMessage[];
  /** Messages looked at, matching or not. */
  scanned: number;
  /** Offset to continue from; absent when nothing was read. */
  nextOffset?: number;
  stoppedBy: StreamReadStop;
}

export interface MoveRequest {
  vhost: string;
  queue: string;
  destination: MoveDestination;
}

export interface MoveResult {
  /** Name of the temporary shovel, in the same vhost. */
  shovel: string;
  /** Ready messages in the source queue by the management statistics, which lag by a few seconds. */
  messages: number;
}
