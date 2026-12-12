import type { OnNodesChange } from '@xyflow/react';
import type { GraphNode } from './canvas/node-model.dto';

/** Where a dragged node was left, in flow coordinates. */
export interface Position {
  x: number;
  y: number;
}

/** What `useGraphLayout` gives the canvas: laid-out nodes and the controls around them. */
export interface GraphLayout {
  nodes: GraphNode[];
  /** Edge labels end in an ellipsis rather than run under the next card. */
  labelMaxPx: number;
  onNodesChange: OnNodesChange<GraphNode>;
  layingOut: boolean;
  refit: () => void;
  /** Fit again after the next layout – when the visible set changes. */
  fitNextLayout: () => void;
  savePosition: (id: string, position: Position) => void;
  resetPositions: () => void;
  /** Present for a few seconds after a reset that discarded dragged positions. */
  undoReset: (() => void) | undefined;
}
