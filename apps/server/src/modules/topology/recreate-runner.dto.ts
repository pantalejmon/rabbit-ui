import type { Caller } from '../../platform/auth/caller.dto.js';
import type { ExchangeDraft, QueueDraft } from './object-edit.dto.js';

/** How messages get from one queue to another (docs/editing.md#moving-messages). */
export type Mover =
  | { kind: 'amqp'; url: string }
  | { kind: 'shovel'; brokerVersion: string }
  /** Only an empty queue can be edited. */
  | { kind: 'none' };

export interface RunContext {
  caller: Caller;
  connId: string;
  vhost: string;
  draft: { object: 'queue'; value: QueueDraft } | { object: 'exchange'; value: ExchangeDraft };
  mover: Mover;
  /** Queue name → type, for the queues the edit deletes (`if-empty` is classic-only). */
  queueTypes: ReadonlyMap<string, string>;
}
