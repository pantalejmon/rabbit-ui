import type { ViewedMessage } from './peek.dto.js';

/**
 * Where a stream reader starts. `last` is the start of the last chunk the broker wrote,
 * not the last message; a timestamp also resolves to the start of a chunk.
 * See docs/messages.md#stream-reader.
 */
export type StreamOffset =
  | { kind: 'first' }
  | { kind: 'last' }
  | { kind: 'offset'; value: number }
  /** ISO 8601 date-time. */
  | { kind: 'timestamp'; value: string };

/** Both parts optional; a message must match every part that is set. */
export interface StreamFilter {
  /** Case-insensitive substring of the payload text (binary payloads never match). */
  text?: string;
  /** Header that must be present; with `value`, its value as text must equal it. */
  header?: { key: string; value?: string };
}

/** A message read from a stream, with its position in the stream. */
export interface StreamMessage extends ViewedMessage {
  offset: number;
}
