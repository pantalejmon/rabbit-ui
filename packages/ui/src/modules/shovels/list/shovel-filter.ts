import type { ShovelRow, ShovelState } from '@rabbit-ui/core/shovels/list.dto';

export type StateFilter = 'all' | 'running' | 'problem';

/** Rows of the vhost (all when undefined) in the state, containing the text anywhere in name or definition. */
export function filterRows(
  all: ShovelRow[],
  text: string,
  state: StateFilter,
  vhost: string | undefined,
): ShovelRow[] {
  const needle = text.trim().toLowerCase();
  return all.filter((r) => {
    if (vhost && r.vhost !== vhost) {
      return false;
    }
    if (
      (state === 'running' && r.state !== 'running') ||
      (state === 'problem' && r.state === 'running')
    ) {
      return false;
    }
    return (
      !needle ||
      [r.name, r.vhost, JSON.stringify(r.definition ?? r.status ?? {})].some((s) =>
        s.toLowerCase().includes(needle),
      )
    );
  });
}

/** Number of shovels per state. */
export function countStates(rows: ShovelRow[]): Record<ShovelState, number> {
  const counts: Record<ShovelState, number> = {
    running: 0,
    starting: 0,
    pending: 0,
    terminated: 0,
    unknown: 0,
  };
  for (const r of rows) {
    counts[r.state]++;
  }
  return counts;
}
