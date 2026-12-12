import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { ExplorerRow, ExplorerSection } from './explorer-rows';

/** What a key press in the explorer does. */
export type ExplorerAction =
  | { type: 'move'; key: string }
  | { type: 'toggle-section'; section: ExplorerSection }
  /** Show the object on the graph, focused, with its details. */
  | { type: 'open'; node: TopologyNode };

function move(row: ExplorerRow | undefined): ExplorerAction | undefined {
  return row && { type: 'move', key: row.key };
}

/** A two-level tree's keys: arrows move and open or close sections, Enter acts, Home and End jump. */
export function explorerKeyAction(
  rows: readonly ExplorerRow[],
  activeKey: string | undefined,
  key: string,
): ExplorerAction | undefined {
  const index = rows.findIndex((row) => row.key === activeKey);
  const row = rows[index];
  switch (key) {
    case 'Home':
      return move(rows[0]);
    case 'End':
      return move(rows.at(-1));
    case 'ArrowDown':
      return move(row ? rows[index + 1] : rows[0]);
    case 'ArrowUp':
      return move(row ? rows[index - 1] : undefined);
  }
  if (!row) {
    return undefined;
  }
  if (row.type === 'section') {
    if (
      key === 'Enter' ||
      (key === 'ArrowRight' && !row.open) ||
      (key === 'ArrowLeft' && row.open)
    ) {
      return { type: 'toggle-section', section: row.section };
    }
    return key === 'ArrowRight' ? move(rows[index + 1]) : undefined;
  }
  if (key === 'Enter') {
    return { type: 'open', node: row.node };
  }
  return key === 'ArrowLeft'
    ? move(rows.slice(0, index).findLast((explorerRow) => explorerRow.type === 'section'))
    : undefined;
}
