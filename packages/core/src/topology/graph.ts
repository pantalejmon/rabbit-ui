import type { EdgeKind, Topology, TopologyEdge, TopologyNode } from './model.js';

export type Direction = 'both' | 'upstream' | 'downstream';

/**
 * Node ids within `depth` hops of `start`. Downstream follows edges in message
 * flow direction (exchange → queue → dead-letter exchange …).
 */
export function neighborhood(
  topology: Pick<Topology, 'edges'>,
  start: readonly string[],
  depth: number,
  direction: Direction = 'both',
  edgeFilter: (edge: TopologyEdge) => boolean = () => true,
): Set<string> {
  const out = new Map<string, TopologyEdge[]>();
  const inc = new Map<string, TopologyEdge[]>();
  for (const edge of topology.edges) {
    if (!edgeFilter(edge)) {
      continue;
    }
    (out.get(edge.source) ?? out.set(edge.source, []).get(edge.source)!).push(edge);
    (inc.get(edge.target) ?? inc.set(edge.target, []).get(edge.target)!).push(edge);
  }
  const seen = new Set(start);
  let frontier = [...start];
  for (let step = 0; step < depth && frontier.length; step++) {
    const next: string[] = [];
    for (const id of frontier) {
      if (direction !== 'upstream') {
        for (const edge of out.get(id) ?? []) {
          visit(edge.target);
        }
      }
      if (direction !== 'downstream') {
        for (const edge of inc.get(id) ?? []) {
          visit(edge.source);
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
  topology: Pick<Topology, 'edges'>,
  start: string,
  maxDepth: number,
  direction: Direction = 'both',
): number[] {
  const sizes: number[] = [];
  for (let depth = 1; depth <= maxDepth; depth++) {
    sizes.push(neighborhood(topology, [start], depth, direction).size);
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
export function filterNodes(topology: Topology, keep: (node: TopologyNode) => boolean): Topology {
  const nodes = topology.nodes.filter(keep);
  const ids = new Set(nodes.map((node) => node.id));
  return {
    ...topology,
    nodes,
    edges: topology.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
  };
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

export function compileSearch(search: string | undefined): ((text: string) => boolean) | undefined {
  const query = search?.trim();
  if (!query) {
    return undefined;
  }
  const re = /^\/(.+)\/([a-z]*)$/.exec(query);
  if (re) {
    try {
      const pattern = new RegExp(re[1]!, re[2]!.includes('i') ? re[2] : `${re[2]}i`);
      return (text) => pattern.test(text);
    } catch {
      /* fall through to substring */
    }
  }
  const lower = query.toLowerCase();
  return (text) => text.toLowerCase().includes(lower);
}

/** Applies the toolbar filters of the topology view. */
export function applyViewFilter(topology: Topology, viewFilter: ViewFilter): Topology {
  const hideDefault = viewFilter.hideDefaultExchange ?? true;
  const hideBuiltins = viewFilter.hideUnusedBuiltins ?? true;
  const kinds = viewFilter.edgeKinds ? new Set(viewFilter.edgeKinds) : undefined;

  const keep = new Set(viewFilter.keep);
  let edges = topology.edges.filter(
    (edge) =>
      (!kinds || kinds.has(edge.kind)) && !(hideDefault && edge.implicit && !keep.has(edge.source)),
  );
  const used = new Set(edges.flatMap((edge) => [edge.source, edge.target]));

  let view = filterNodes({ ...topology, edges }, (node) => {
    if (keep.has(node.id)) {
      return true;
    }
    if (node.kind === 'exchange' && node.name === '' && hideDefault && !used.has(node.id)) {
      return false;
    }
    if (node.builtin && node.name !== '' && hideBuiltins && !used.has(node.id)) {
      return false;
    }
    if (viewFilter.hideExclusive && node.exclusive) {
      return false;
    }
    if (viewFilter.hideAutoDelete && node.autoDelete) {
      return false;
    }
    return true;
  });

  const match = compileSearch(viewFilter.search);
  if (match) {
    const hits = view.nodes.filter((node) => match(node.name)).map((node) => node.id);
    const keep = neighborhood(view, hits, 1);
    view = filterNodes(view, (node) => keep.has(node.id));
  }
  edges = view.edges;
  return { ...view, edges };
}
