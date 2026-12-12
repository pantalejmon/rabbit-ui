import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { ExplorerSection } from './explorer-rows.dto';

/** What a key press in the explorer does. */
export type ExplorerAction =
  | { type: 'move'; key: string }
  | { type: 'toggle-section'; section: ExplorerSection }
  /** Show the object on the graph, focused, with its details. */
  | { type: 'open'; node: TopologyNode };
