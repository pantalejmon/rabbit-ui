import { useMemo } from 'react';
import { applyViewFilter, filterNodes, neighborhood } from '@rabbit-ui/core/topology/graph.logic';
import type { Direction } from '@rabbit-ui/core/topology/graph.dto';
import { collapseGroups, suggestGroups } from '@rabbit-ui/core/topology/grouping.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { EDGE_KINDS, type ViewFilters } from './view-filters';

export interface FocusState {
  nodeId: string;
  depth: number;
  direction: Direction;
}

/** The part of the topology on screen: filters, search, focus and collapsed groups applied. */
export function useViewGraph({
  topology,
  filters,
  search,
  focus,
  grouping,
  expanded,
}: {
  topology: Topology | undefined;
  filters: ViewFilters;
  search: string;
  focus: FocusState | null;
  /** False while simulating – the trace needs every node. */
  grouping: boolean;
  expanded: ReadonlySet<string>;
}): Topology | undefined {
  return useMemo(() => {
    if (!topology) {
      return undefined;
    }
    let view = applyViewFilter(topology, {
      ...filters,
      edgeKinds: EDGE_KINDS.filter((k) => !filters.hiddenEdgeKinds.includes(k)),
      search,
      // an object opened from the palette or the explorer is shown even when a filter hides it
      keep: focus ? [focus.nodeId] : [],
    });
    if (focus && view.nodes.some((n) => n.id === focus.nodeId)) {
      const keep = neighborhood(view, [focus.nodeId], focus.depth, focus.direction);
      view = filterNodes(view, (n) => keep.has(n.id));
    }
    if (grouping) {
      const groups = suggestGroups(view).filter(
        (g) => !expanded.has(g.id) && !(focus && g.memberIds.includes(focus.nodeId)),
      );
      view = collapseGroups(view, groups);
    }
    return view;
  }, [topology, filters, search, focus, grouping, expanded]);
}
