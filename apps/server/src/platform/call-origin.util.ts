import { AsyncLocalStorage } from 'node:async_hooks';
import type { CallOrigin } from './request-log.dto.js';

/** Who the broker calls of the current async context are made for (docs/navigation.md#requests). */
const origin = new AsyncLocalStorage<CallOrigin>();

/** Runs `fn` (and everything it starts) as made for `who` – read when a call is recorded. */
export function runAs<TResult>(who: CallOrigin, fn: () => TResult): TResult {
  return origin.run(who, fn);
}

/** The origin set by the nearest `runAs`, if any. */
export function currentOrigin(): CallOrigin | undefined {
  return origin.getStore();
}
