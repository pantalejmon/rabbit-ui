export interface HubOptions {
  /** Lower bound for client-requested intervals. */
  minIntervalMs: number;
  defaultIntervalMs: number;
  /** With live events, bindings and policies are still re-read this often as a safety net. */
  structureResyncMs: number;
  /** Delay before refreshing after an event – coalesces bursts (e.g. a definitions import). */
  eventDebounceMs: number;
}
