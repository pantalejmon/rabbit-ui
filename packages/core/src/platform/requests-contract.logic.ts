import type { RequestLogEntry } from './requests-contract.dto.js';

/** A call that did not get a successful answer. */
export function failed(entry: RequestLogEntry): boolean {
  return entry.error !== undefined || entry.status === undefined || entry.status >= 400;
}
