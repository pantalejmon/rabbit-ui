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
  return all.filter((shovelRow) => {
    if (vhost && shovelRow.vhost !== vhost) {
      return false;
    }
    if (
      (state === 'running' && shovelRow.state !== 'running') ||
      (state === 'problem' && shovelRow.state === 'running')
    ) {
      return false;
    }
    return (
      !needle ||
      [
        shovelRow.name,
        shovelRow.vhost,
        JSON.stringify(shovelRow.definition ?? shovelRow.status ?? {}),
      ].some((field) => field.toLowerCase().includes(needle))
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
  for (const row of rows) {
    counts[row.state]++;
  }
  return counts;
}
