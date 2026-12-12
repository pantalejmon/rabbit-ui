import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { naturalCompare } from '@platform/format/format.util';

export type ExplorerSection = 'queues' | 'exchanges';

export const EXPLORER_SECTIONS: readonly ExplorerSection[] = ['queues', 'exchanges'];

/** One line of the explorer. Every line has the same height, which keeps the list virtual. */
export type ExplorerRow =
  | {
      type: 'section';
      key: string;
      section: ExplorerSection;
      /** Unknown until the topology has loaded – not 0. */
      count: number | undefined;
      open: boolean;
    }
  | { type: 'item'; key: string; node: TopologyNode };

export interface ExplorerState {
  open: Readonly<Record<ExplorerSection, boolean>>;
  filter: string;
}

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
