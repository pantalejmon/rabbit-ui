import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { StatusDot } from '@platform/ui/StatusDot';
import type { TopologyStream } from '../live/topology-stream.dto';
import type { JSX } from 'react';

/** Loading, empty and error states drawn over the canvas. */
export function CanvasOverlay({
  stream,
  view,
  layingOut,
  hasNodes,
  onClear,
}: {
  stream: TopologyStream;
  view: Topology | undefined;
  layingOut: boolean;
  hasNodes: boolean;
  onClear: () => void;
}): JSX.Element | null {
  if (!stream.topology && stream.problem) {
    return (
      <div className="topo__overlay">
        <ProblemNotice title="Cannot load the topology" problem={stream.problem} />
      </div>
    );
  }
  if (!stream.topology || (layingOut && !hasNodes)) {
    return (
      <div className="topo__overlay">
        <p className="topo__overlay-status">
          <StatusDot tone="info" pulse />{' '}
          {stream.topology ? 'Arranging the graph…' : 'Loading the topology…'}
        </p>
      </div>
    );
  }
  if (stream.topology.nodes.length === 0) {
    return (
      <div className="topo__overlay">
        <div className="empty">
          <h2>This virtual host is empty</h2>
          <p>It has no exchanges or queues this user can see.</p>
        </div>
      </div>
    );
  }
  if (view && view.nodes.length === 0) {
    return (
      <div className="topo__overlay">
        <div className="empty">
          <h2>Nothing matches</h2>
          <button className="btn" onClick={onClear}>
            Clear search and focus
          </button>
        </div>
      </div>
    );
  }
  return null;
}
