import type { Topology, TopologyEdge, TopologyNode } from './model.js';

const GROUP_PREFIX: Record<TopologyNode['kind'], string> = {
  exchange: 'x',
  queue: 'q',
  remote: 'r',
  client: 'c',
};

export interface NodeGroup {
  id: string;
  /** Members share this name prefix, e.g. `orders.` */
  prefix: string;
  kind: TopologyNode['kind'];
  memberIds: string[];
}

/**
 * Suggests groups of nodes sharing a name prefix (up to the first separator).
 * Only prefixes with at least `minSize` members of the same kind qualify.
 */
export function suggestGroups(
  topology: Topology,
  separators = /[.:_/-]/,
  minSize = 3,
): NodeGroup[] {
  const buckets = new Map<string, TopologyNode[]>();
  for (const node of topology.nodes) {
    if (node.builtin || node.missing) {
      continue;
    }
    const match = separators.exec(node.name);
    if (!match || match.index === 0) {
      continue;
    }
    const prefix = node.name.slice(0, match.index + 1);
    const key = `${node.kind}\0${node.vhost}\0${prefix}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(node);
  }
  return [...buckets.entries()]
    .filter(([, members]) => members.length >= minSize)
    .map(([key, members]) => {
      const [kind, vhost, prefix] = key.split('\0') as [TopologyNode['kind'], string, string];
      return {
        id: `g:${GROUP_PREFIX[kind]}:${encodeURIComponent(vhost)}/${encodeURIComponent(prefix)}`,
        prefix,
        kind,
        memberIds: members.map((member) => member.id),
      };
    })
    .sort((leftItem, rightItem) => rightItem.memberIds.length - leftItem.memberIds.length);
}

export interface CollapsedNode extends TopologyNode {
  group: { prefix: string; memberIds: string[] };
}

/**
 * Replaces each collapsed group with one aggregate node. Edges are re-pointed
 * and de-duplicated; stats are summed.
 */
export function collapseGroups(topology: Topology, groups: readonly NodeGroup[]): Topology {
  if (groups.length === 0) {
    return topology;
  }
  const owner = new Map<string, NodeGroup>();
  for (const group of groups) {
    for (const id of group.memberIds) {
      owner.set(id, group);
    }
  }

  const nodes: TopologyNode[] = [];
  const aggregates = new Map<string, CollapsedNode>();
  for (const node of topology.nodes) {
    const nodeGroup = owner.get(node.id);
    if (!nodeGroup) {
      nodes.push(node);
      continue;
    }
    let agg = aggregates.get(nodeGroup.id);
    if (!agg) {
      agg = {
        ...node,
        id: nodeGroup.id,
        name: `${nodeGroup.prefix}*`,
        type: node.type,
        arguments: {},
        effectivePolicy: {},
        stats: {},
        group: { prefix: nodeGroup.prefix, memberIds: nodeGroup.memberIds },
      };
      aggregates.set(nodeGroup.id, agg);
      nodes.push(agg);
    }
    if (agg.type !== node.type) {
      agg.type = 'mixed';
    }
    const nodeStats = agg.stats!;
    for (const [key, value] of Object.entries(node.stats ?? {})) {
      if (typeof value === 'number') {
        (nodeStats as Record<string, number>)[key] =
          ((nodeStats as Record<string, number>)[key] ?? 0) + value;
      }
    }
  }

  const seen = new Set<string>();
  const edges: TopologyEdge[] = [];
  for (const edge of topology.edges) {
    const source = owner.get(edge.source)?.id ?? edge.source;
    const target = owner.get(edge.target)?.id ?? edge.target;
    if (source === target) {
      continue;
    }
    const grouped = source !== edge.source || target !== edge.target;
    const key = grouped ? `${edge.kind}:${source}>${target}` : edge.id;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    edges.push(
      grouped
        ? ({ ...edge, id: key, source, target, routingKey: undefined } as TopologyEdge)
        : edge,
    );
  }
  return { ...topology, nodes, edges };
}

export function isCollapsed(node: TopologyNode): node is CollapsedNode {
  return 'group' in node;
}
