import { fmtRate } from '@platform/format/format.util';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useNodeStats } from '../live/useNodeStats';
import { NodeFrame, NodeHead } from './NodeFrame';
import { NODE_SIZE } from './node-model.logic';
import type { GraphNode } from './node-model.dto';
import { useCanvas } from './useCanvas';

export const ExchangeNode = memo(function ExchangeNode({ data }: NodeProps<GraphNode>) {
  const node = data.node;
  const { store, ratesAvailable } = useCanvas();
  const stats = useNodeStats(store, node.id);
  const className = [
    'tnode--exchange',
    node.builtin && 'tnode--builtin',
    node.missing && 'tnode--missing',
    isCollapsed(node) && 'tnode--group',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <NodeFrame node={node} className={className} size={NODE_SIZE.exchange}>
      <NodeHead node={node} kind={node.missing ? 'exchange' : node.type} />
      <div className="tnode__name" title={displayName(node)}>
        {displayName(node)}
      </div>
      {!node.missing && ratesAvailable && (
        <div className="tnode__metrics">
          <span title="Published to this exchange">
            In <b>{fmtRate(stats?.publishIn ?? 0)}</b>
          </span>
          <span title="Routed onwards">
            Out <b>{fmtRate(stats?.publishOut ?? 0)}</b>
          </span>
        </div>
      )}
    </NodeFrame>
  );
});
