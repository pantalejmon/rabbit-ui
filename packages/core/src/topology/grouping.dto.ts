import type { TopologyNode } from './model.dto.js';

export interface NodeGroup {
  id: string;
  /** Members share this name prefix, e.g. `orders.` */
  prefix: string;
  kind: TopologyNode['kind'];
  memberIds: string[];
}

export interface CollapsedNode extends TopologyNode {
  group: { prefix: string; memberIds: string[] };
}
