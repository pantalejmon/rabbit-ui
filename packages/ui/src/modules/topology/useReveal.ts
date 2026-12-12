import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { useReactFlow } from '@xyflow/react';
import { useCallback, useEffect, useState } from 'react';
import type { GraphEdge } from './canvas/edges.dto';
import { NODE_SIZE } from './canvas/node-model.logic';
import type { GraphNode } from './canvas/node-model.dto';
import { REVEAL_DELAY_MS, REVEAL_DURATION_MS, REVEAL_ZOOM } from './useSelection';
import type { Reveal } from './reveal.dto';

interface RevealOptions {
  /** The graph currently drawn; a node outside it has to be revealed first. */
  readonly view: Topology | undefined;
  readonly layoutNodes: readonly GraphNode[];
  /** Makes a hidden node visible again (clears focus and search, expands its group). */
  readonly revealHidden: (nodeId: string) => void;
  readonly select: (selection: { nodeId: string }) => void;
}

/** Moves the viewport to a node picked from a list (findings, simulator, details) and selects it. */
export function useReveal({ view, layoutNodes, revealHidden, select }: RevealOptions): Reveal {
  const flow = useReactFlow<GraphNode, GraphEdge>();
  const [pendingReveal, setPendingReveal] = useState<string | null>(null);

  /** Selects a node named somewhere else (findings, simulator, details) and centres the canvas on it. */
  const revealNode = useCallback(
    (id: string) => {
      if (!view?.nodes.some((node) => node.id === id)) {
        revealHidden(id);
      }
      select({ nodeId: id });
      const node = flow.getNode(id);
      if (node) {
        const size = NODE_SIZE[node.data.node.kind];
        void flow.setCenter(node.position.x + size.width / 2, node.position.y + size.height / 2, {
          zoom: Math.max(flow.getZoom(), REVEAL_ZOOM),
          duration: REVEAL_DURATION_MS,
        });
      }
    },
    [view, revealHidden, select, flow],
  );

  useEffect(() => {
    if (!pendingReveal || !layoutNodes.some((layoutNode) => layoutNode.id === pendingReveal)) {
      return;
    }
    const timer = setTimeout(() => {
      setPendingReveal(null);
      revealNode(pendingReveal);
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pendingReveal, layoutNodes, revealNode]);

  return {
    revealNode,
    /** Reveals a node as soon as it appears in the layout, e.g. right after creating it. */
    revealWhenDrawn: setPendingReveal,
  };
}
