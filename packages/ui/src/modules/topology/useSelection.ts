import { useCallback, useEffect, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { GraphEdge } from './canvas/edges';
import { NODE_SIZE, type GraphNode } from './canvas/node-model';

export type Selection = { nodeId: string } | { edgeId: string } | null;
export type SidePanel = 'details' | 'simulator' | null;

const REVEAL_ZOOM = 0.9;
const REVEAL_DURATION_MS = 300;
/** A created node is selected one frame after it appears, once React Flow knows its position. */
const REVEAL_DELAY_MS = 50;

/** What is selected and which side panel is open. */
export function useSelection() {
  const [selection, setSelection] = useState<Selection>(null);
  const [panel, setPanel] = useState<SidePanel>(null);

  const select = useCallback((next: NonNullable<Selection>) => {
    setSelection(next);
    setPanel('details');
  }, []);

  const clearSelection = useCallback(() => {
    setSelection(null);
    setPanel((current) => (current === 'details' ? null : current));
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
    setSelection(null);
  }, []);

  return {
    selectedNodeId: selection && 'nodeId' in selection ? selection.nodeId : undefined,
    selectedEdgeId: selection && 'edgeId' in selection ? selection.edgeId : undefined,
    panel,
    setPanel,
    select,
    clearSelection,
    closePanel,
  };
}

interface RevealOptions {
  /** The graph currently drawn; a node outside it has to be revealed first. */
  readonly view: Topology | undefined;
  readonly layoutNodes: readonly GraphNode[];
  /** Makes a hidden node visible again (clears focus and search, expands its group). */
  readonly revealHidden: (nodeId: string) => void;
  readonly select: (selection: { nodeId: string }) => void;
}

/** Moves the viewport to a node picked from a list (findings, simulator, details) and selects it. */
export function useReveal({ view, layoutNodes, revealHidden, select }: RevealOptions) {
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
