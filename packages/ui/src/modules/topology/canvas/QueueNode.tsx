import { fmtCompact, fmtRate } from '@platform/format/format.util';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useNodeStats } from '../live/useNodeStats';
import { NodeFrame, NodeHead } from './NodeFrame';
import { NODE_SIZE, queueHealth } from './node-model.logic';
import type { GraphNode } from './node-model.dto';
import { useCanvas } from './useCanvas';

/** Shown for a count the broker does not report – it collects no statistics, see the source. */
const NOT_REPORTED = '–';
const NOT_REPORTED_TITLE = 'Not reported – the broker collects no queue statistics';

function compact(value: number | undefined): string {
  if (value === undefined) {
    return NOT_REPORTED;
  }
  const compacted = fmtCompact(value);
  return `${compacted.value}${compacted.unit}`;
}

export const QueueNode = memo(function QueueNode({ data }: NodeProps<GraphNode>) {
  const node = data.node;
  const { store } = useCanvas();
  const stats = useNodeStats(store, node.id);
  const health = queueHealth(node, stats);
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
        <span
          title={
            stats?.messages === undefined ? NOT_REPORTED_TITLE : 'Ready and unacknowledged messages'
          }
        >
          <b>{compact(stats?.messages)}</b> msgs
        </span>
        <span
          title={stats?.consumers === undefined ? NOT_REPORTED_TITLE : 'Consumers'}
          className={health === 'warn' ? 'tnode__metric--warn' : undefined}
        >
          <b>{stats?.consumers ?? NOT_REPORTED}</b> consumers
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
