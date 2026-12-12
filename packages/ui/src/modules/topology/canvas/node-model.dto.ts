import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { Node } from '@xyflow/react';

export type GraphNode = Node<{ node: TopologyNode }, TopologyNode['kind']>;

export type QueueHealth = 'ok' | 'warn' | 'err';

export interface NodeFlag {
  label: string;
  title: string;
  tone?: 'ok' | 'warn' | 'err' | 'info';
}
