import type { ShovelStatus } from '../management/resources.js';
import { redactAmqpUri } from './amqp-uri.js';
import type { ShovelValue } from './form.js';

/** Copy of a parameter value with passwords in every URI replaced by `***`. */
export function redactShovelValue(v: ShovelValue): ShovelValue {
  const out: ShovelValue = { ...v };
  for (const key of ['src-uri', 'dest-uri']) {
    const u = v[key];
    if (typeof u === 'string') {
      out[key] = redactAmqpUri(u);
    } else if (Array.isArray(u)) {
      out[key] = u.map((x) => redactAmqpUri(String(x)));
    }
  }
  return out;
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
  for (const d of definitions ?? []) {
    rows.set(key(d.vhost, d.name), {
      name: d.name,
      vhost: d.vhost,
      type: 'dynamic',
      definition: redactShovelValue(d.value),
      state: statuses ? 'pending' : 'unknown',
    });
  }
  for (const s of statuses ?? []) {
    const k = key(s.vhost, s.name);
    const row = rows.get(k);
    const state: ShovelState = ['running', 'starting', 'terminated'].includes(s.state)
      ? (s.state as ShovelState)
      : 'unknown';
    if (row) {
      row.status = s;
      row.state = state;
    } else {
      rows.set(k, {
        name: s.name,
        vhost: s.vhost,
        type: s.type === 'static' ? 'static' : 'dynamic',
        status: s,
        state,
      });
    }
  }
  return [...rows.values()].sort(
    (a, b) => a.vhost.localeCompare(b.vhost) || a.name.localeCompare(b.name),
  );
}
