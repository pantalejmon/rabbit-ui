import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';

export interface CanvasHandlers {
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
  onClearSelection: () => void;
  onHover: (id: string | null) => void;
  onExpandGroup: (id: string) => void;
  onMoveNode: (id: string, position: { x: number; y: number }) => void;
  onBind: (source: TopologyNode, target: TopologyNode) => void;
  onFit: () => void;
}
