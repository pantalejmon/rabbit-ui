import { fmtRate } from '@platform/format/format.util';
import { EdgeLabelRenderer, getBezierPath, useViewportStore, type EdgeProps } from '@xyflow/react';
import { memo } from 'react';
import { useNodeStats } from '../live/useNodeStats';
import { EDGE_CURVATURE, edgeClassName, edgeLabel } from './edge.logic';
import type { GraphEdge } from './edges.dto';
import { edgeRate, flowAnimation } from './flow.logic';
import { FlowDots } from './FlowDots';
import { useCanvas } from './useCanvas';

export const TopologyEdgeView = memo(function TopologyEdgeView(props: EdgeProps<GraphEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  const edge = data!.edge;
  const { highlight, store, ratesAvailable, marks, onSelectEdge } = useCanvas();
  const showLabels = useViewportStore((viewportStore) => viewportStore.transform[2] > 0.6);
  const targetStats = useNodeStats(store, edge.target);
  const sourceStats = useNodeStats(store, edge.source);
  const rate = ratesAvailable ? edgeRate(edge, sourceStats, targetStats) : 0;
  const animation = flowAnimation(rate);
  // Shovel or federation link state, styled the same way (`terminated` and `error` are failures).
  const linkState = edge.shovel?.state ?? edge.federation?.status;

  const [path, lx, ly] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    curvature: EDGE_CURVATURE,
  });
  const dim = highlight ? !highlight.edges.has(id) : false;
  const hit = highlight ? highlight.edges.has(id) : false;
  const label = edgeLabel(edge);
  const cls = edgeClassName(edge);

  return (
    <>
      <path
        d={path}
        className={cls}
        data-dim={dim}
        data-hit={hit}
        data-diff={marks?.[id]?.status}
      />
      {/* wide invisible stroke for easier clicking */}
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        className="react-flow__edge-interaction"
      >
        {animation && <title>{`About ${fmtRate(rate)}`}</title>}
      </path>
      {animation && !dim && (
        <>
          {/* shown instead of the dots when the system asks for reduced motion */}
          <path d={path} className="tedge-flow" />
          <FlowDots path={path} animation={animation} />
        </>
      )}
      {label && (showLabels || hit) && (
        <EdgeLabelRenderer>
          <div
            className={`tedge-label tedge-label--${edge.kind}${linkState ? ` tedge-label--${linkState}` : ''} nodrag nopan`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
            data-dim={dim}
            data-hit={hit}
            title={label}
            onClick={() => onSelectEdge(id)}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const edgeTypes = { topology: TopologyEdgeView };
