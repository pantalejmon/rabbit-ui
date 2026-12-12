import { memo } from 'react';
import {
  EdgeLabelRenderer,
  getBezierPath,
  useViewportStore,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';
import { useCanvas } from './context';
import { edgeRate, flowAnimation } from './flow';
import { FlowDots } from './FlowDots';
import { useNodeStats } from '../live/stats-store';
import { fmtRate } from '@platform/format/format.util';

export type GraphEdge = Edge<{ edge: TopologyEdge }, 'topology'>;

/** The text on an edge: routing key, header match, consumers, rate, … */
export function edgeLabel(edge: TopologyEdge): string | undefined {
  if (edge.kind === 'dead-letter') {
    return edge.routingKey !== undefined
      ? `dead-letter, key ${edge.routingKey || '(empty)'}`
      : 'dead-letter';
  }
  if (edge.kind === 'alternate') {
    return 'unroutable';
  }
  if (edge.kind === 'shovel') {
    return `shovel ${edge.shovel?.name ?? ''}`.trim();
  }
  if (edge.kind === 'federation') {
    return `federation ${edge.federation?.upstream ?? ''}`.trim();
  }
  if (edge.kind === 'publish') {
    return edge.publishRate ? fmtRate(edge.publishRate) : undefined;
  }
  if (edge.kind === 'consume') {
    return edge.consumers === 1 ? '1 consumer' : `${edge.consumers ?? 0} consumers`;
  }
  if (edge.arguments && 'x-match' in edge.arguments) {
    const parts = Object.entries(edge.arguments)
      .filter(([name]) => name !== 'x-match')
      .map(([key, value]) => `${key}=${String(value)}`);
    return `${String(edge.arguments['x-match'])}: ${parts.join(' ')}`;
  }
  return edge.routingKey || undefined;
}

/** Bezier curvature of every edge – the image export draws the same curves. */
export const EDGE_CURVATURE = 0.35;

/** The classes that style an edge's stroke (topology.css); shovel and link state included. */
export function edgeClassName(edge: TopologyEdge): string {
  const linkState = edge.shovel?.state ?? edge.federation?.status;
  return `tedge tedge--${edge.kind}${edge.implicit ? ' tedge--implicit' : ''}${linkState ? ` tedge--${linkState}` : ''}`;
}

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
