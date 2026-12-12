import type { EdgeKind, Topology } from '@rabbit-ui/core/topology/model.dto';

export interface ViewFilters {
  hideDefaultExchange: boolean;
  hideUnusedBuiltins: boolean;
  hideExclusive: boolean;
  hideAutoDelete: boolean;
  /** Stored as "hidden" so edge kinds added later are visible by default. */
  hiddenEdgeKinds: EdgeKind[];
  /** The clients layer: applications and what they publish to and consume from. */
  showClients?: boolean;
}

export const DEFAULT_FILTERS: ViewFilters = {
  hideDefaultExchange: true,
  hideUnusedBuiltins: true,
  hideExclusive: false,
  hideAutoDelete: false,
  hiddenEdgeKinds: [],
};

export const EDGE_KINDS: readonly EdgeKind[] = [
  'binding',
  'dead-letter',
  'alternate',
  'shovel',
  'federation',
  'publish',
  'consume',
];

/** Kinds whose toggle is shown only when the graph has such edges. */
export const OPTIONAL_EDGE_KINDS: readonly EdgeKind[] = [
  'shovel',
  'federation',
  'publish',
  'consume',
];

export const EDGE_LABEL: Record<EdgeKind, string> = {
  binding: 'Bindings',
  'dead-letter': 'Dead-letter',
  alternate: 'Alternate',
  shovel: 'Shovels',
  federation: 'Federation',
  publish: 'Publishes',
  consume: 'Consumes',
};

export function toggleEdgeKind(filters: ViewFilters, kind: EdgeKind): ViewFilters {
  const hidden = filters.hiddenEdgeKinds.includes(kind);
  return {
    ...filters,
    hiddenEdgeKinds: hidden
      ? filters.hiddenEdgeKinds.filter((hiddenEdgeKind) => hiddenEdgeKind !== kind)
      : [...filters.hiddenEdgeKinds, kind],
  };
}

/** Explicit edges per kind – implicit default-exchange bindings are not counted. */
export function edgeCounts(topology: Topology | undefined): Record<EdgeKind, number> {
  const counts: Record<EdgeKind, number> = {
    binding: 0,
    'dead-letter': 0,
    alternate: 0,
    shovel: 0,
    federation: 0,
    publish: 0,
    consume: 0,
  };
  for (const edge of topology?.edges ?? []) {
    if (!edge.implicit) {
      counts[edge.kind]++;
    }
  }
  return counts;
}
