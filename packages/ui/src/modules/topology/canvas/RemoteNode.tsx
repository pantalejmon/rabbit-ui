import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import { NodeFrame } from './NodeFrame';
import { NODE_SIZE } from './node-model.logic';
import type { GraphNode } from './node-model.dto';

/** Shovel endpoint or federation upstream outside this vhost – another vhost or broker. */
export const RemoteNode = memo(function RemoteNode({ data }: NodeProps<GraphNode>) {
  const node = data.node;
  const remote = node.remote;
  return (
    <NodeFrame
      node={node}
      className={`tnode--remote tnode--via-${remote?.via ?? 'shovel'}`}
      size={NODE_SIZE.remote}
    >
      <div className="tnode__head">
        <span className="tnode__kind">Remote {remote?.object}</span>
        {remote?.note && (
          <span className="tnode__flags">
            <span
              className="tnode__flag tnode__flag--warn"
              title="The shovel declares it when it starts"
            >
              {remote.note}
            </span>
          </span>
        )}
      </div>
      <div className="tnode__name" title={displayName(node)}>
        {displayName(node)}
      </div>
      {remote && (
        <div className="tnode__metrics" title={`${remote.host}, virtual host ${remote.vhost}`}>
          <span className="truncate">
            {remote.host}, <b>{remote.vhost}</b>
          </span>
        </div>
      )}
    </NodeFrame>
  );
});
