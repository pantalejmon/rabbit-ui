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
    if (!edgeFilter(e)) {
      continue;
    }
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
    (inc.get(e.target) ?? inc.set(e.target, []).get(e.target)!).push(e);
  }
  const seen = new Set(start);
  let frontier = [...start];
  for (let d = 0; d < depth && frontier.length; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      if (direction !== 'upstream') {
        for (const e of out.get(id) ?? []) {
          visit(e.target);
        }
      }
      if (direction !== 'downstream') {
        for (const e of inc.get(id) ?? []) {
          visit(e.source);
        }
      }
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

/** How many nodes a focus of 1, 2, … `maxDepth` hops around `start` shows, the start included. */
export function neighborhoodSizes(
  t: Pick<Topology, 'edges'>,
  start: string,
  maxDepth: number,
  direction: Direction = 'both',
): number[] {
  const sizes: number[] = [];
  for (let depth = 1; depth <= maxDepth; depth++) {
    sizes.push(neighborhood(t, [start], depth, direction).size);
  }
  return sizes;
}

/** A focus larger than this is no longer readable at a glance. */
export const READABLE_FOCUS_NODES = 40;

/**
 * The deepest focus up to `preferred` hops that stays readable – at least one hop, which shows
 * the node and its direct neighbours however many they are.
 */
export function readableDepth(sizes: readonly number[], preferred: number): number {
  for (let depth = Math.min(preferred, sizes.length); depth > 1; depth--) {
    if ((sizes[depth - 1] ?? 0) <= READABLE_FOCUS_NODES) {
      return depth;
    }
  }
  return 1;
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
  /**
   * Node ids shown whatever the other filters say – the object the user asked to see, e.g. an
   * `amq.*` exchange opened from the palette. The default exchange keeps its implicit bindings.
   */
  keep?: readonly string[];
}

export function compileSearch(search: string | undefined): ((s: string) => boolean) | undefined {
  const q = search?.trim();
  if (!q) {
    return undefined;
  }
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

  const keep = new Set(f.keep);
  let edges = t.edges.filter(
    (e) => (!kinds || kinds.has(e.kind)) && !(hideDefault && e.implicit && !keep.has(e.source)),
  );
  const used = new Set(edges.flatMap((e) => [e.source, e.target]));

  let view = filterNodes({ ...t, edges }, (n) => {
    if (keep.has(n.id)) {
      return true;
    }
    if (n.kind === 'exchange' && n.name === '' && hideDefault && !used.has(n.id)) {
      return false;
    }
    if (n.builtin && n.name !== '' && hideBuiltins && !used.has(n.id)) {
      return false;
    }
    if (f.hideExclusive && n.exclusive) {
      return false;
    }
    if (f.hideAutoDelete && n.autoDelete) {
      return false;
    }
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
