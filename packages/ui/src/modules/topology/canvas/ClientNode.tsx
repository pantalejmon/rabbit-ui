import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { NodeFrame, NodeHead } from './NodeFrame';
import { NODE_SIZE } from './node-model.logic';
import type { GraphNode } from './node-model.dto';

/** An application connected to the broker – the clients layer (docs/topology.md#clients). */
export const ClientNode = memo(function ClientNode({ data }: NodeProps<GraphNode>) {
  const node = data.node;
  const client = node.client;
  const connections = client?.connections ?? 0;
  return (
    <NodeFrame node={node} className="tnode--client" size={NODE_SIZE.client}>
      <NodeHead node={node} kind="client" />
      <div className="tnode__name" title={node.name}>
        {node.name}
      </div>
      <div className="tnode__metrics">
        <span>
          <b>{connections}</b> {connections === 1 ? 'connection' : 'connections'}
        </span>
        {client && client.users.length > 0 && (
          <span className="truncate" title={`Users: ${client.users.join(', ')}`}>
            {client.users.join(', ')}
          </span>
        )}
      </div>
    </NodeFrame>
  );
});
