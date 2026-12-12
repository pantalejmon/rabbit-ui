import type { ViewedMessage } from './peek.dto.js';

export interface TailBinding {
  routingKey: string;
  /** Binding arguments; a headers exchange with none and `x-match: all` matches everything. */
  arguments: Record<string, string>;
}

export interface TailedMessage extends ViewedMessage {
  /** When rabbit-ui received it (ISO), not when it was published. */
  receivedAt: string;
}

/**
 * Messages on `GET /api/connections/:id/messages/tail` (server-sent events, `event:` = `type`).
 * `ended` is the last event: the tail queue is gone.
 */
export type TailEvent =
  | { type: 'started'; queue: string; maxRatePerSecond: number; queueLimit: number }
  | { type: 'message'; message: TailedMessage }
  | { type: 'ended'; reason: string };
