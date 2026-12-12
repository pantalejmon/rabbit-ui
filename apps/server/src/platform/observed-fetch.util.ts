import type { FetchLike } from '@rabbit-ui/core/management/client.dto';
import { performance } from 'node:perf_hooks';
import type { ObservedCall } from './request-log.dto.js';
/** Longest error reason kept from a response body. */
const MAX_REASON_CHARS = 300;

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
