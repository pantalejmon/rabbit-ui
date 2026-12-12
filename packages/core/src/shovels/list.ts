import type { ShovelStatus } from '../management/resources.js';
import { redactUriFields } from './amqp-uri.js';
import type { ShovelValue } from './form.js';

/** The parameter fields that hold broker URIs. */
export const SHOVEL_URI_KEYS = ['src-uri', 'dest-uri'] as const;

/** Copy of a parameter value with passwords in every URI replaced by `***`. */
export function redactShovelValue(value: ShovelValue): ShovelValue {
  return redactUriFields(value, SHOVEL_URI_KEYS);
}

export type ShovelState = 'running' | 'starting' | 'terminated' | 'pending' | 'unknown';

export interface ShovelRow {
  name: string;
  vhost: string;
  type: 'dynamic' | 'static';
  /** Redacted definition. Missing for static shovels and when the user may not read parameters. */
  definition?: ShovelValue;
  status?: ShovelStatus;
  /** `pending` = defined, but the broker reports no status yet (still connecting). */
  state: ShovelState;
}

/**
 * Combines definitions (`/api/parameters/shovel`) with status (`/api/shovels`).
 * Either list may be missing – the user may lack the tag for one of them.
 */
export function mergeShovels(
  definitions: ReadonlyArray<{ name: string; vhost: string; value: ShovelValue }> | undefined,
  statuses: readonly ShovelStatus[] | undefined,
): ShovelRow[] {
  const rows = new Map<string, ShovelRow>();
  const key = (vhost: string, name: string) => `${vhost}\0${name}`;
  for (const definition of definitions ?? []) {
    rows.set(key(definition.vhost, definition.name), {
      name: definition.name,
      vhost: definition.vhost,
      type: 'dynamic',
      definition: redactShovelValue(definition.value),
      state: statuses ? 'pending' : 'unknown',
    });
  }
  for (const status of statuses ?? []) {
    const id = key(status.vhost, status.name);
    const row = rows.get(id);
    const state: ShovelState = ['running', 'starting', 'terminated'].includes(status.state)
      ? (status.state as ShovelState)
      : 'unknown';
    if (row) {
      row.status = status;
      row.state = state;
    } else {
      rows.set(id, {
        name: status.name,
        vhost: status.vhost,
        type: status.type === 'static' ? 'static' : 'dynamic',
        status: status,
        state,
      });
    }
  }
  return [...rows.values()].sort(
    (leftShovelRow, rightShovelRow) =>
      leftShovelRow.vhost.localeCompare(rightShovelRow.vhost) ||
      leftShovelRow.name.localeCompare(rightShovelRow.name),
  );
}
