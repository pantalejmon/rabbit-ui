import type { ExplorerRow, ExplorerSection } from './explorer-rows';

/** What a key press in the explorer does. */
export type ExplorerAction =
  | { type: 'move'; key: string }
  | { type: 'toggle-section'; section: ExplorerSection }
  | { type: 'expand'; nodeId: string }
  | { type: 'collapse'; nodeId: string }
  | { type: 'open-neighbour'; nodeId: string }
  | { type: 'show-on-graph'; nodeId: string };

/** Headings of a neighbourhood and "not connected" carry no action; the cursor skips them. */
function focusable(row: ExplorerRow): boolean {
  return row.type !== 'relation' && row.type !== 'empty';
}

function step(rows: readonly ExplorerRow[], from: number, by: 1 | -1): ExplorerRow | undefined {
  for (let i = from + by; i >= 0 && i < rows.length; i += by) {
    if (focusable(rows[i]!)) {
      return rows[i];
    }
  }
  return undefined;
}

function move(row: ExplorerRow | undefined): ExplorerAction | undefined {
  return row && { type: 'move', key: row.key };
}

/** A tree's keys: arrows move and open or close, Enter acts, Home and End jump. */
export function explorerKeyAction(
  rows: readonly ExplorerRow[],
  activeKey: string | undefined,
  key: string,
): ExplorerAction | undefined {
  const index = rows.findIndex((r) => r.key === activeKey);
  const row = rows[index];
  switch (key) {
    case 'Home':
      return move(rows.find(focusable));
    case 'End':
      return move(step(rows, rows.length, -1));
    case 'ArrowDown':
      return move(row ? step(rows, index, 1) : rows.find(focusable));
    case 'ArrowUp':
      return move(row ? step(rows, index, -1) : undefined);
  }
  if (!row) {
    return undefined;
  }
  switch (row.type) {
    case 'section':
      if (
        key === 'Enter' ||
        (key === 'ArrowRight' && !row.open) ||
        (key === 'ArrowLeft' && row.open)
      ) {
        return { type: 'toggle-section', section: row.section };
      }
      return key === 'ArrowRight' ? move(step(rows, index, 1)) : undefined;
    case 'item':
      if (key === 'Enter') {
        return row.expanded
          ? { type: 'collapse', nodeId: row.node.id }
          : { type: 'expand', nodeId: row.node.id };
      }
      if (key === 'ArrowRight') {
        return row.expanded ? move(step(rows, index, 1)) : { type: 'expand', nodeId: row.node.id };
      }
      if (key === 'ArrowLeft') {
        return row.expanded
          ? { type: 'collapse', nodeId: row.node.id }
          : move(rows.slice(0, index).findLast((r) => r.type === 'section'));
      }
      return undefined;
    case 'details':
    case 'neighbour':
      if (key === 'ArrowLeft') {
        return move(rows.find((r) => r.key === row.parentKey));
      }
      if (key !== 'Enter') {
        return undefined;
      }
      if (row.type === 'details') {
        return { type: 'show-on-graph', nodeId: row.node.id };
      }
      // a remote shovel endpoint is not listed, so there is nothing to open
      return row.node && row.node.kind !== 'remote'
        ? { type: 'open-neighbour', nodeId: row.node.id }
        : undefined;
    default:
      return undefined;
  }
}
