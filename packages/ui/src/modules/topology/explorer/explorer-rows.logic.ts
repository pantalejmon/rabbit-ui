import { naturalCompare } from '@platform/format/format.util';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { ExplorerRow, ExplorerSection, ExplorerState } from './explorer-rows.dto';

export const EXPLORER_SECTIONS: readonly ExplorerSection[] = ['queues', 'exchanges'];
const SECTION_KIND = { queues: 'queue', exchanges: 'exchange' } as const;

/** User objects by name, then the built-in exchanges (the default exchange and `amq.*`). */
function byName(left: TopologyNode, right: TopologyNode): number {
  return (
    Number(left.builtin) - Number(right.builtin) ||
    naturalCompare(displayName(left), displayName(right))
  );
}

/**
 * The explorer as a flat list: a header per section and the matching objects under an open one.
 * An object opens on the graph (docs/topology.md#explorer); remote shovel endpoints are not
 * listed.
 */
export function explorerRows(topology: Topology | undefined, state: ExplorerState): ExplorerRow[] {
  const needle = state.filter.trim().toLowerCase();
  const rows: ExplorerRow[] = [];
  for (const section of EXPLORER_SECTIONS) {
    const items = (topology?.nodes ?? [])
      .filter(
        (node) =>
          node.kind === SECTION_KIND[section] &&
          !node.missing &&
          (needle === '' || displayName(node).toLowerCase().includes(needle)),
      )
      .sort(byName);
    const open = state.open[section];
    rows.push({ type: 'section', key: section, section, count: topology && items.length, open });
    if (open) {
      rows.push(...items.map((node) => ({ type: 'item', key: node.id, node }) as const));
    }
  }
  return rows;
}
