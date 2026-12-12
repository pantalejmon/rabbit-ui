import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import type { FetchLike } from '@rabbit-ui/core/management/client';
import { failed, type RequestLogEntry } from '@rabbit-ui/core/platform/requests-contract';

/** Calls kept in memory for the Requests panel; the oldest are dropped first. */
export const REQUEST_LOG_ENTRIES = 500;
/** Longest error reason kept from a response body. */
const MAX_REASON_CHARS = 300;

/** Who a broker call is made for: a user's request, or named background work. */
export interface CallOrigin {
  by?: string;
  background?: string;
}

const origin = new AsyncLocalStorage<CallOrigin>();

/** Runs `fn` (and everything it starts) as made for `who` – read when a call is recorded. */
export function runAs<TResult>(who: CallOrigin, fn: () => TResult): TResult {
  return origin.run(who, fn);
}

/** What the fetch wrapper observes about one call. */
export interface ObservedCall {
  at: string;
  method: string;
  url: string;
  status?: number;
  ms: number;
  error?: string;
}

interface Stored extends RequestLogEntry {
  /**
   * The broker user whose credentials the call used; absent for the connection's own, whose
   * answers every rabbit-ui user may see anyway.
   */
  brokerUser?: string;
}

export interface RequestViewer {
  name: string;
  brokerUser?: string | undefined;
  /** Admins of every connection see every call. */
  seesAll: boolean;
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
    const who = origin.getStore() ?? { background: 'rabbit-ui' };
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

/** The broker's `reason` (or `error`) from an error body, shortened; undefined without one. */
async function reasonOf(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.text()).slice(0, 4 * MAX_REASON_CHARS);
    const parsed = JSON.parse(body) as { reason?: unknown; error?: unknown };
    const reason = parsed.reason ?? parsed.error;
    return typeof reason === 'string' ? reason.slice(0, MAX_REASON_CHARS) : undefined;
  } catch {
    // not JSON (a proxy's HTML page, an empty body): the status says enough
    return undefined;
  }
}

/** "ECONNREFUSED", "timed out" – the short cause of a call that got no response. */
function transportError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') {
      return 'timed out';
    }
    if (error.name === 'AbortError') {
      return 'cancelled';
    }
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    return typeof code === 'string' ? code : error.message;
  }
  return String(error);
}

/** `inner` (or the global fetch) reporting every call to `observe` – status, time, error. */
export function observedFetch(
  inner: FetchLike | undefined,
  observe: (call: ObservedCall) => void,
): FetchLike {
  const send: FetchLike = inner ?? ((input, init) => globalThis.fetch(input, init));
  return async (input, init) => {
    const at = new Date().toISOString();
    const started = performance.now();
    const method = init.method ?? 'GET';
    const ms = () => Math.round(performance.now() - started);
    let res: Response;
    try {
      res = await send(input, init);
    } catch (error) {
      observe({ at, method, url: input, ms: ms(), error: transportError(error) });
      throw error;
    }
    const took = ms();
    const error = res.ok ? undefined : await reasonOf(res.clone());
    observe({ at, method, url: input, status: res.status, ms: took, ...(error && { error }) });
    return res;
  };
}
