import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';
import type { Edge } from '@xyflow/react';

export type GraphEdge = Edge<{ edge: TopologyEdge }, 'topology'>;
