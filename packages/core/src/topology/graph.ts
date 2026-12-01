import type { EdgeKind, Topology, TopologyEdge, TopologyNode } from './model.js';

export type Direction = 'both' | 'upstream' | 'downstream';

/**
 * Node ids within `depth` hops of `start`. Downstream follows edges in message
 * flow direction (exchange → queue → dead-letter exchange …).
 */
export function neighborhood(
  t: Pick<Topology, 'edges'>,
  start: readonly string[],
  depth: number,
  direction: Direction = 'both',
  edgeFilter: (e: TopologyEdge) => boolean = () => true,
): Set<string> {
  const out = new Map<string, TopologyEdge[]>();
  const inc = new Map<string, TopologyEdge[]>();
  for (const e of t.edges) {
    if (!edgeFilter(e)) continue;
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
    (inc.get(e.target) ?? inc.set(e.target, []).get(e.target)!).push(e);
  }
  const seen = new Set(start);
  let frontier = [...start];
  for (let d = 0; d < depth && frontier.length; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      if (direction !== 'upstream') for (const e of out.get(id) ?? []) visit(e.target);
      if (direction !== 'downstream') for (const e of inc.get(id) ?? []) visit(e.source);
    }
    frontier = next;
    function visit(id: string) {
      if (!seen.has(id)) {
        seen.add(id);
        next.push(id);
      }
    }
  }
  return seen;
}

/** Keeps nodes matching `keep` and the edges between them. */
export function filterNodes(t: Topology, keep: (n: TopologyNode) => boolean): Topology {
  const nodes = t.nodes.filter(keep);
  const ids = new Set(nodes.map((n) => n.id));
  return { ...t, nodes, edges: t.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) };
}

export interface ViewFilter {
  /** Hide the default exchange and its implicit bindings. Default true. */
  hideDefaultExchange?: boolean;
  /** Hide `amq.*` exchanges that have no bindings. Default true. */
  hideUnusedBuiltins?: boolean;
  hideExclusive?: boolean;
  hideAutoDelete?: boolean;
  edgeKinds?: readonly EdgeKind[];
  /** Case-insensitive substring or `/regex/`. Matching nodes plus their direct neighbours are shown. */
  search?: string;
}

export function compileSearch(search: string | undefined): ((s: string) => boolean) | undefined {
  const q = search?.trim();
  if (!q) return undefined;
  const re = /^\/(.+)\/([a-z]*)$/.exec(q);
  if (re) {
    try {
      const r = new RegExp(re[1]!, re[2]!.includes('i') ? re[2] : `${re[2]}i`);
      return (s) => r.test(s);
    } catch {
      /* fall through to substring */
    }
  }
  const lower = q.toLowerCase();
  return (s) => s.toLowerCase().includes(lower);
}

/** Applies the toolbar filters of the topology view. */
export function applyViewFilter(t: Topology, f: ViewFilter): Topology {
  const hideDefault = f.hideDefaultExchange ?? true;
  const hideBuiltins = f.hideUnusedBuiltins ?? true;
  const kinds = f.edgeKinds ? new Set(f.edgeKinds) : undefined;

  let edges = t.edges.filter((e) => (!kinds || kinds.has(e.kind)) && !(hideDefault && e.implicit));
  const used = new Set(edges.flatMap((e) => [e.source, e.target]));

  let view = filterNodes({ ...t, edges }, (n) => {
    if (n.kind === 'exchange' && n.name === '' && hideDefault && !used.has(n.id)) return false;
    if (n.builtin && n.name !== '' && hideBuiltins && !used.has(n.id)) return false;
    if (f.hideExclusive && n.exclusive) return false;
    if (f.hideAutoDelete && n.autoDelete) return false;
    return true;
  });

  const match = compileSearch(f.search);
  if (match) {
    const hits = view.nodes.filter((n) => match(n.name)).map((n) => n.id);
    const keep = neighborhood(view, hits, 1);
    view = filterNodes(view, (n) => keep.has(n.id));
  }
  edges = view.edges;
  return { ...view, edges };
}

// ------------------------------------------------------------------ grouping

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
    if (n.builtin || n.missing) continue;
    const m = separators.exec(n.name);
    if (!m || m.index === 0) continue;
    const prefix = n.name.slice(0, m.index + 1);
    const key = `${n.kind}\0${n.vhost}\0${prefix}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(n);
  }
  return [...buckets.entries()]
    .filter(([, members]) => members.length >= minSize)
    .map(([key, members]) => {
      const [kind, vhost, prefix] = key.split('\0') as [TopologyNode['kind'], string, string];
      return {
        id: `g:${kind === 'exchange' ? 'x' : kind === 'queue' ? 'q' : 'r'}:${encodeURIComponent(vhost)}/${encodeURIComponent(prefix)}`,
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
  if (groups.length === 0) return t;
  const owner = new Map<string, NodeGroup>();
  for (const g of groups) for (const id of g.memberIds) owner.set(id, g);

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
    if (agg.type !== n.type) agg.type = 'mixed';
    const s = agg.stats!;
    for (const [k, v] of Object.entries(n.stats ?? {})) {
      if (typeof v === 'number')
        (s as Record<string, number>)[k] = ((s as Record<string, number>)[k] ?? 0) + v;
    }
  }

  const seen = new Set<string>();
  const edges: TopologyEdge[] = [];
  for (const e of t.edges) {
    const source = owner.get(e.source)?.id ?? e.source;
    const target = owner.get(e.target)?.id ?? e.target;
    if (source === target) continue;
    const grouped = source !== e.source || target !== e.target;
    const key = grouped ? `${e.kind}:${source}>${target}` : e.id;
    if (seen.has(key)) continue;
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
