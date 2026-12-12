import { useMemo } from 'react';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { RouteResult } from '@rabbit-ui/core/topology/routing.dto';
import type { Highlight } from './canvas/canvas-context.dto';

/** What stays bright: the simulated route, or the hovered node and its edges. */
export function useHighlight(
  simulation: RouteResult | undefined,
  hover: string | null,
  view: Topology | undefined,
): Highlight | null {
  return useMemo(() => {
    if (simulation) {
      return {
        nodes: new Set([...simulation.exchanges, ...simulation.queues]),
        edges: new Set(simulation.edgeIds),
      };
    }
    if (hover && view) {
      const edges = view.edges.filter((edge) => edge.source === hover || edge.target === hover);
      return {
        nodes: new Set([hover, ...edges.flatMap((edge) => [edge.source, edge.target])]),
        edges: new Set(edges.map((edge) => edge.id)),
      };
    }
    return null;
  }, [simulation, hover, view]);
}
