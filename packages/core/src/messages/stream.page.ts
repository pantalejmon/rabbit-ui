import type { StreamReadResult, StreamReadStop } from './contract.dto.js';
import type { StreamFilter, StreamMessage } from './stream.dto.js';
import { isFilterEmpty, matchesStreamFilter } from './stream.logic.js';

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
