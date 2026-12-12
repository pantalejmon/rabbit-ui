import type { TailedMessage } from '@rabbit-ui/core/messages/tail.dto';

export interface ShownMessage extends TailedMessage {
  /** Arrival number in this tail – a stable list key. */
  seq: number;
}

export type TailState =
  | { status: 'idle' }
  | { status: 'starting' }
  | { status: 'live'; queue: string; maxRatePerSecond: number; queueLimit: number }
  | { status: 'ended'; reason: string };

export interface TailTarget {
  vhost: string;
  exchange: string;
  pattern: string;
}
