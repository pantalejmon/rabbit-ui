import {
  neighbours,
  type Neighbour,
  type NeighbourRelation,
} from '@rabbit-ui/core/topology/neighbours';
import { displayName, type Topology, type TopologyNode } from '@rabbit-ui/core/topology/model';

export type ExplorerSection = 'queues' | 'exchanges';

export const EXPLORER_SECTIONS: readonly ExplorerSection[] = ['queues', 'exchanges'];

/** One line of the explorer. Every line has the same height, which keeps the list virtual. */
export type ExplorerRow =
  | { type: 'section'; key: string; section: ExplorerSection; count: number; open: boolean }
  | { type: 'item'; key: string; node: TopologyNode; expanded: boolean }
  | { type: 'details'; key: string; parentKey: string; node: TopologyNode }
  | { type: 'relation'; key: string; parentKey: string; relation: NeighbourRelation }
  | {
      type: 'neighbour';
      key: string;
      parentKey: string;
      neighbour: Neighbour;
      node: TopologyNode | undefined;
      via: TopologyNode | undefined;
    }
  | { type: 'empty'; key: string; parentKey: string; text: string };

export interface ExplorerState {
  open: Readonly<Record<ExplorerSection, boolean>>;
  /** Node ids shown with their neighbourhood. */
  expanded: ReadonlySet<string>;
  filter: string;
}

const SECTION_KIND = { queues: 'queue', exchanges: 'exchange' } as const;

/** User objects by name, then the built-in exchanges (the default exchange and `amq.*`). */
function byName(a: TopologyNode, b: TopologyNode): number {
  return Number(a.builtin) - Number(b.builtin) || displayName(a).localeCompare(displayName(b));
}

function neighbourhoodRows(t: Topology, byId: Map<string, TopologyNode>, item: TopologyNode) {
  const parentKey = item.id;
  const rows: ExplorerRow[] = [
    { type: 'details', key: `${parentKey}|details`, parentKey, node: item },
  ];
  const groups = neighbours(t, item.id);
  if (groups.length === 0) {
    rows.push({
      type: 'empty',
      key: `${parentKey}|empty`,
      parentKey,
      text: 'Not connected to anything',
    });
  }
  for (const group of groups) {
    rows.push({
      type: 'relation',
      key: `${parentKey}|${group.relation}`,
      parentKey,
      relation: group.relation,
    });
    for (const neighbour of group.neighbours) {
      rows.push({
        type: 'neighbour',
        key: `${parentKey}|${group.relation}|${neighbour.edge.id}`,
        parentKey,
        neighbour,
        node: byId.get(neighbour.nodeId),
        via: neighbour.viaId === undefined ? undefined : byId.get(neighbour.viaId),
      });
    }
  }
  return rows;
}

/**
 * The explorer as a flat list: a header per section, the matching objects under an open one and
 * the neighbourhood under every expanded object. Remote shovel endpoints are not listed on their
 * own; they appear as neighbours.
 */
export function explorerRows(t: Topology, state: ExplorerState): ExplorerRow[] {
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const needle = state.filter.trim().toLowerCase();
  const rows: ExplorerRow[] = [];
  for (const section of EXPLORER_SECTIONS) {
    const items = t.nodes
      .filter(
        (n) =>
          n.kind === SECTION_KIND[section] &&
          !n.missing &&
          (needle === '' || displayName(n).toLowerCase().includes(needle)),
      )
      .sort(byName);
    const open = state.open[section];
    rows.push({ type: 'section', key: section, section, count: items.length, open });
    if (!open) {
      continue;
    }
    for (const node of items) {
      const expanded = state.expanded.has(node.id);
      rows.push({ type: 'item', key: node.id, node, expanded });
      if (expanded) {
        rows.push(...neighbourhoodRows(t, byId, node));
      }
    }
  }
  return rows;
}

/** The section an object is listed in, or none (remote endpoints). */
export function sectionOf(node: TopologyNode): ExplorerSection | undefined {
  if (node.kind === 'queue') {
    return 'queues';
  }
  return node.kind === 'exchange' ? 'exchanges' : undefined;
}
