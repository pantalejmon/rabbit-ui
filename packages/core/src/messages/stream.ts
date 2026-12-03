import type { StreamReadResult, StreamReadStop } from './contract.js';
import type { ViewedMessage } from './peek.js';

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

function isFilterEmpty(filter: StreamFilter | undefined): boolean {
  return !filter?.text && !filter?.header?.key;
}

function headerText(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}

export function matchesStreamFilter(message: ViewedMessage, filter: StreamFilter): boolean {
  if (filter.text) {
    if (message.payload_encoding !== 'string') {
      return false;
    }
    if (!message.payload.toLowerCase().includes(filter.text.toLowerCase())) {
      return false;
    }
  }
  const wanted = filter.header;
  if (wanted?.key) {
    const headers = message.properties.headers ?? {};
    if (!Object.hasOwn(headers, wanted.key)) {
      return false;
    }
    if (wanted.value !== undefined && headerText(headers[wanted.key]) !== wanted.value) {
      return false;
    }
  }
  return true;
}

/**
 * Collects one page of a stream read: keeps matching messages, counts every message
 * looked at, and says when to stop. Pure, so the server's consumer stays a thin loop.
 */
export class StreamPage {
  private readonly matched: StreamMessage[] = [];
  private scanned = 0;
  private lastOffset: number | undefined;

  constructor(
    private readonly count: number,
    private readonly maxScan: number,
    private readonly filter: StreamFilter | undefined,
  ) {}

  /** Adds the next message; returns why the read should stop, or undefined to go on. */
  add(message: StreamMessage): StreamReadStop | undefined {
    this.scanned++;
    this.lastOffset = message.offset;
    if (isFilterEmpty(this.filter) || matchesStreamFilter(message, this.filter!)) {
      this.matched.push(message);
    }
    if (this.matched.length >= this.count) {
      return 'count';
    }
    return this.scanned >= this.maxScan ? 'scan-limit' : undefined;
  }

  result(stoppedBy: StreamReadStop): StreamReadResult {
    const result: StreamReadResult = { messages: this.matched, scanned: this.scanned, stoppedBy };
    if (this.lastOffset !== undefined) {
      result.nextOffset = this.lastOffset + 1;
    }
    return result;
  }
}
