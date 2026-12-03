import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping';
import { fmtCompact, fmtRate } from '@platform/format/format';
import { useNodeStats } from '../live/stats-store';
import { useCanvas } from './context';
import { NodeFrame, NodeHead } from './NodeFrame';
import { NODE_SIZE, queueHealth, type GraphNode } from './node-model';

function compact(n: number | undefined): string {
  const f = fmtCompact(n ?? 0);
  return `${f.value}${f.unit}`;
}

export const QueueNode = memo(function QueueNode({ data }: NodeProps<GraphNode>) {
  const node = data.node;
  const { store } = useCanvas();
  const stats = useNodeStats(store, node.id);
  const health = queueHealth(stats);
  const total = stats?.messages ?? 0;
  const readyPct = total ? ((stats?.ready ?? 0) / total) * 100 : 0;
  const unackedPct = total ? ((stats?.unacked ?? 0) / total) * 100 : 0;
  const className = [
    'tnode--queue',
    health !== 'ok' && `tnode--${health}`,
    isCollapsed(node) && 'tnode--group',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <NodeFrame node={node} className={className} size={NODE_SIZE.queue}>
      <NodeHead node={node} kind={node.type} />
      <div className="tnode__name" title={node.name}>
        {node.name}
      </div>
      <div className="tnode__metrics">
        <span title="Ready and unacknowledged messages">
          <b>{compact(total)}</b> msgs
        </span>
        <span title="Consumers" className={health === 'warn' ? 'tnode__metric--warn' : undefined}>
          <b>{stats?.consumers ?? 0}</b> consumers
        </span>
        {(stats?.publishIn ?? 0) > 0 && (
          <span title="Incoming rate">
            <b>{fmtRate(stats?.publishIn)}</b> in
          </span>
        )}
      </div>
      <div className="tnode__fill" title="Ready and unacknowledged share of the messages">
        <span className="tnode__fill-ready" style={{ width: `${readyPct}%` }} />
        <span
          className="tnode__fill-unacked"
          style={{ left: `${readyPct}%`, width: `${unackedPct}%` }}
        />
      </div>
    </NodeFrame>
  );
});
