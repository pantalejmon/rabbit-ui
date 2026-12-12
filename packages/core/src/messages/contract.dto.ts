import type { PublishBody } from '../management/resources.dto.js';
import type { ApiProblem } from '../platform/api-problem.dto.js';
import type { MoveDestination } from './move.dto.js';
import type { PeekedMessage, PeekMode } from './peek.dto.js';
import type { StreamFilter, StreamMessage, StreamOffset } from './stream.dto.js';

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
