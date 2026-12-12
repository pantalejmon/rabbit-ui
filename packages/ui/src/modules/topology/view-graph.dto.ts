import type { Direction } from '@rabbit-ui/core/topology/graph.dto';

export interface FocusState {
  nodeId: string;
  depth: number;
  direction: Direction;
}
