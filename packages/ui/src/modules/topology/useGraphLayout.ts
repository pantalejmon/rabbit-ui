import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNodesInitialized, useNodesState, useReactFlow, useViewportStore } from '@xyflow/react';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { fitTargets } from './canvas/fit-targets.logic';
import { computeLayout } from './canvas/layout.logic';
import { edgeLabel } from './canvas/edge.logic';
import { labelMaxPx, layerSpacing, layoutEdges } from './canvas/layout-input.logic';
import { NODE_SIZE } from './canvas/node-model.logic';
import type { GraphEdge } from './canvas/edges.dto';
import type { Positions } from './canvas/layout.dto';
import type { GraphNode } from './canvas/node-model.dto';
import type { GraphLayout, Position } from './graph-layout.dto';

const LAYOUT_ORDER: Record<TopologyNode['kind'], number> = {
  client: 0,
  exchange: 1,
  queue: 2,
  remote: 2,
};

/** Room for the overlays: zoom controls on the left, the legend at the bottom (#127). */
const FIT_PADDING = { top: '24px', right: '32px', bottom: '64px', left: '80px' } as const;
const FIT_INSET_X_PX = 32 + 80;
const FIT_INSET_Y_PX = 24 + 64;
const FIT_MAX_ZOOM = 1.1;
const FIT_MIN_ZOOM = 0.15;
const REFIT_DURATION_MS = 250;
/** How long _Undo_ is offered after resetting dragged positions. */
const RESET_UNDO_MS = 8000;

/** Identifies the structure a layout was computed for: nodes and edges, not their stats. */
function structureKey(view: Topology | undefined): string {
  return view
    ? JSON.stringify([
        view.nodes.map((node) => [node.id, node.kind]),
        view.edges.map((edge) => [edge.source, edge.target]),
      ])
    : '';
}

/**
 * ELK layout in a worker, positions the user dragged (kept per connection and vhost),
 * and fitting the view once React Flow has measured the nodes.
 */
export function useGraphLayout(
  view: Topology | undefined,
  storageKey: string,
  selectedNodeId: string | undefined,
): GraphLayout {
  const flow = useReactFlow<GraphNode, GraphEdge>();
  const width = useViewportStore((viewportStore) => viewportStore.width);
  const height = useViewportStore((viewportStore) => viewportStore.height);
  const layoutKey = useMemo(() => structureKey(view), [view]);
  const spacing = useMemo(() => layerSpacing((view?.edges ?? []).map(edgeLabel)), [view]);
  // positions remember the structure they belong to; a mismatch means "laying out"
  const [layout, setLayout] = useState<{ key: string; positions: Positions }>({
    key: '',
    positions: new Map(),
  });
  const [manual, setManual] = useLocalStorage<Record<string, Position>>(storageKey, {});
  // dragged positions before the last reset, while it can still be undone
  const [beforeReset, setBeforeReset] = useState<Record<string, Position> | null>(null);
  useEffect(() => {
    if (!beforeReset) {
      return;
    }
    const timer = setTimeout(() => setBeforeReset(null), RESET_UNDO_MS);
    return () => clearTimeout(timer);
  }, [beforeReset]);
  const fitPending = useRef(true);
  const layingOut = layout.key !== layoutKey;

  useEffect(() => {
    if (!view) {
      return;
    }
    let cancelled = false;
    const key = layoutKey;
    computeLayout({
      // clients, exchanges, then queues: ELK uses the model order as a hint for the flow direction
      nodes: [...view.nodes]
        .sort((leftNode, rightNode) => LAYOUT_ORDER[leftNode.kind] - LAYOUT_ORDER[rightNode.kind])
        .map((node) => ({ id: node.id, ...NODE_SIZE[node.kind] })),
      edges: layoutEdges(view.edges).map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
      })),
      layerSpacingPx: spacing,
    })
      .then((positions) => !cancelled && setLayout({ key, positions }))
      // keep the old positions on failure, but stop showing "laying out"
      .catch(() => !cancelled && setLayout((current) => ({ key, positions: current.positions })));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- layoutKey captures the structure
  }, [layoutKey]);

  const builtNodes = useMemo<GraphNode[]>(() => {
    const positions = layout.positions;
    return (view?.nodes ?? []).flatMap((node) => {
      const position = manual[node.id] ?? positions.get(node.id);
      if (!position) {
        return [];
      }
      const size = NODE_SIZE[node.kind];
      return [
        {
          id: node.id,
          type: node.kind,
          position,
          data: { node: node },
          selected: node.id === selectedNodeId,
          width: size.width,
          height: size.height,
        },
      ];
    });
  }, [view, layout.positions, manual, selectedNodeId]);

  const [nodes, setNodes, onNodesChange] = useNodesState<GraphNode>([]);
  useEffect(() => setNodes(builtNodes), [builtNodes, setNodes]);

  // fit only once React Flow has measured the nodes – earlier calls see empty bounds
  const initialized = useNodesInitialized();
  useEffect(() => {
    if (!initialized || layingOut || !fitPending.current || nodes.length === 0) {
      return;
    }
    fitPending.current = false;
    // the part of the canvas the fit may use: without the room kept for the overlays
    const targets = fitTargets(
      nodes,
      { width: width - FIT_INSET_X_PX, height: height - FIT_INSET_Y_PX },
      FIT_MIN_ZOOM,
    );
    void flow.fitView({
      padding: FIT_PADDING,
      maxZoom: FIT_MAX_ZOOM,
      minZoom: FIT_MIN_ZOOM,
      duration: 0,
      ...(targets && { nodes: targets }),
    });
  }, [initialized, layingOut, nodes, flow, width, height]);

  const refit = useCallback(() => {
    fitPending.current = true;
    void flow.fitView({ padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, duration: REFIT_DURATION_MS });
  }, [flow]);

  /** Fit again after the next layout – when the visible set changes. */
  const fitNextLayout = useCallback(() => {
    fitPending.current = true;
  }, []);

  return {
    nodes,
    /** For the canvas: labels end in an ellipsis rather than run under the next card. */
    labelMaxPx: labelMaxPx(spacing),
    onNodesChange,
    layingOut,
    refit,
    fitNextLayout,
    savePosition: (id: string, position: Position) => setManual({ ...manual, [id]: position }),
    resetPositions: () => {
      setBeforeReset(Object.keys(manual).length > 0 ? manual : null);
      setManual({});
      refit();
    },
    /** Present for a few seconds after a reset that discarded dragged positions. */
    undoReset: beforeReset
      ? () => {
          setManual(beforeReset);
          setBeforeReset(null);
          refit();
        }
      : undefined,
  };
}
