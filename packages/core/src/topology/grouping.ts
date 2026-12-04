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
export function suggestGroups(t: Topology, separators = /[.:_/-]/, minSize = 3): NodeGroup[] {
  const buckets = new Map<string, TopologyNode[]>();
  for (const n of t.nodes) {
    if (n.builtin || n.missing) {
      continue;
    }
    const m = separators.exec(n.name);
    if (!m || m.index === 0) {
      continue;
    }
    const prefix = n.name.slice(0, m.index + 1);
    const key = `${n.kind}\0${n.vhost}\0${prefix}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(n);
  }
  return [...buckets.entries()]
    .filter(([, members]) => members.length >= minSize)
    .map(([key, members]) => {
      const [kind, vhost, prefix] = key.split('\0') as [TopologyNode['kind'], string, string];
      return {
        id: `g:${GROUP_PREFIX[kind]}:${encodeURIComponent(vhost)}/${encodeURIComponent(prefix)}`,
        prefix,
        kind,
        memberIds: members.map((m) => m.id),
      };
    })
    .sort((a, b) => b.memberIds.length - a.memberIds.length);
}

export interface CollapsedNode extends TopologyNode {
  group: { prefix: string; memberIds: string[] };
}

/**
 * Replaces each collapsed group with one aggregate node. Edges are re-pointed
 * and de-duplicated; stats are summed.
 */
export function collapseGroups(t: Topology, groups: readonly NodeGroup[]): Topology {
  if (groups.length === 0) {
    return t;
  }
  const owner = new Map<string, NodeGroup>();
  for (const g of groups) {
    for (const id of g.memberIds) {
      owner.set(id, g);
    }
  }

  const nodes: TopologyNode[] = [];
  const aggregates = new Map<string, CollapsedNode>();
  for (const n of t.nodes) {
    const g = owner.get(n.id);
    if (!g) {
      nodes.push(n);
      continue;
    }
    let agg = aggregates.get(g.id);
    if (!agg) {
      agg = {
        ...n,
        id: g.id,
        name: `${g.prefix}*`,
        type: n.type,
        arguments: {},
        effectivePolicy: {},
        stats: {},
        group: { prefix: g.prefix, memberIds: g.memberIds },
      };
      aggregates.set(g.id, agg);
      nodes.push(agg);
    }
    if (agg.type !== n.type) {
      agg.type = 'mixed';
    }
    const s = agg.stats!;
    for (const [k, v] of Object.entries(n.stats ?? {})) {
      if (typeof v === 'number') {
        (s as Record<string, number>)[k] = ((s as Record<string, number>)[k] ?? 0) + v;
      }
    }
  }

  const seen = new Set<string>();
  const edges: TopologyEdge[] = [];
  for (const e of t.edges) {
    const source = owner.get(e.source)?.id ?? e.source;
    const target = owner.get(e.target)?.id ?? e.target;
    if (source === target) {
      continue;
    }
    const grouped = source !== e.source || target !== e.target;
    const key = grouped ? `${e.kind}:${source}>${target}` : e.id;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    edges.push(
      grouped ? ({ ...e, id: key, source, target, routingKey: undefined } as TopologyEdge) : e,
    );
  }
  return { ...t, nodes, edges };
}

export function isCollapsed(n: TopologyNode): n is CollapsedNode {
  return 'group' in n;
}
