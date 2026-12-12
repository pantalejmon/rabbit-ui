import { failed } from '@rabbit-ui/core/platform/requests-contract.logic';
import type { RequestLogEntry } from '@rabbit-ui/core/platform/requests-contract.dto';
import { currentOrigin } from './call-origin.util.js';
import type { ObservedCall, RequestViewer } from './request-log.dto.js';

/** Calls kept in memory for the Requests panel; the oldest are dropped first. */
export const REQUEST_LOG_ENTRIES = 500;

interface Stored extends RequestLogEntry {
  /**
   * The broker user whose credentials the call used; absent for the connection's own, whose
   * answers every rabbit-ui user may see anyway.
   */
  brokerUser?: string;
}

/**
 * The most recent broker calls (docs/navigation.md#requests). A user sees the calls their own
 * requests caused, and background calls made with credentials they share; admins see all.
 */
export class RequestLog {
  private readonly entries: Stored[] = [];

  constructor(readonly capacity = REQUEST_LOG_ENTRIES) {}

  record(
    connectionId: string,
    service: RequestLogEntry['service'],
    call: ObservedCall,
    brokerUser: string | undefined,
  ): void {
    const who = currentOrigin() ?? { background: 'rabbit-ui' };
    const url = new URL(call.url);
    this.entries.push({
      at: call.at,
      connectionId,
      service,
      method: call.method,
      path: url.pathname + url.search,
      ...(call.status !== undefined && { status: call.status }),
      ms: call.ms,
      ...(call.error !== undefined && { error: call.error }),
      ...(who.by !== undefined && { by: who.by }),
      ...(who.background !== undefined && { background: who.background }),
      ...(brokerUser !== undefined && { brokerUser }),
    });
    if (this.entries.length > this.capacity) {
      this.entries.shift();
    }
  }

  /** Newest first. */
  visibleTo(
    viewer: RequestViewer,
    filter: { errorsOnly?: boolean | undefined; connectionId?: string | undefined } = {},
  ): RequestLogEntry[] {
    const out: RequestLogEntry[] = [];
    for (let index = this.entries.length - 1; index >= 0; index--) {
      const { brokerUser, ...entry } = this.entries[index]!;
      const own =
        entry.by !== undefined
          ? entry.by === viewer.name
          : brokerUser === undefined || brokerUser === viewer.brokerUser;
      if (
        (viewer.seesAll || own) &&
        (!filter.errorsOnly || failed(entry)) &&
        (filter.connectionId === undefined || entry.connectionId === filter.connectionId)
      ) {
        out.push(entry);
      }
    }
    return out;
  }
}
