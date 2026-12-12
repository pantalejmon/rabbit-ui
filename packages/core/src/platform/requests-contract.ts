/**
 * One HTTP call rabbit-ui made to a broker's Management API or to Prometheus, as
 * `GET /api/requests` returns it (docs/navigation.md#requests). Never a body: they can hold
 * shovel URIs and message payloads.
 */
export interface RequestLogEntry {
  /** ISO 8601, when the call started. */
  at: string;
  connectionId: string;
  service: 'management' | 'prometheus';
  method: string;
  /** Path and query, without scheme and host. */
  path: string;
  /** Absent when no response came: refused, unreachable, timed out. */
  status?: number;
  ms: number;
  /** Why it failed: the broker's reason, the transport error or the timeout. */
  error?: string;
  /** The rabbit-ui user whose request caused the call. */
  by?: string;
  /** Background work that made the call instead, e.g. `Live topology`. */
  background?: string;
}

export interface RequestLogPage {
  /** Newest first. */
  entries: RequestLogEntry[];
  /** How many calls the server keeps; older ones are gone. */
  capacity: number;
}

/** A call that did not get a successful answer. */
export function failed(entry: RequestLogEntry): boolean {
  return entry.error !== undefined || entry.status === undefined || entry.status >= 400;
}
