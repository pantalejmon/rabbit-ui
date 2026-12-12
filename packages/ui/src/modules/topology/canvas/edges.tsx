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
export function edgeLabel(e: TopologyEdge): string | undefined {
  if (e.kind === 'dead-letter') {
    return e.routingKey !== undefined
      ? `dead-letter, key ${e.routingKey || '(empty)'}`
      : 'dead-letter';
  }
  if (e.kind === 'alternate') {
    return 'unroutable';
  }
  if (e.kind === 'shovel') {
    return `shovel ${e.shovel?.name ?? ''}`.trim();
  }
  if (e.kind === 'federation') {
    return `federation ${e.federation?.upstream ?? ''}`.trim();
  }
  if (e.kind === 'publish') {
    return e.publishRate ? fmtRate(e.publishRate) : undefined;
  }
  if (e.kind === 'consume') {
    return e.consumers === 1 ? '1 consumer' : `${e.consumers ?? 0} consumers`;
  }
  if (e.arguments && 'x-match' in e.arguments) {
    const parts = Object.entries(e.arguments)
      .filter(([k]) => k !== 'x-match')
      .map(([k, v]) => `${k}=${String(v)}`);
    return `${String(e.arguments['x-match'])}: ${parts.join(' ')}`;
  }
  return e.routingKey || undefined;
}

/** Bezier curvature of every edge – the image export draws the same curves. */
export const EDGE_CURVATURE = 0.35;

/** The classes that style an edge's stroke (topology.css); shovel and link state included. */
export function edgeClassName(e: TopologyEdge): string {
  const linkState = e.shovel?.state ?? e.federation?.status;
  return `tedge tedge--${e.kind}${e.implicit ? ' tedge--implicit' : ''}${linkState ? ` tedge--${linkState}` : ''}`;
}

export const TopologyEdgeView = memo(function TopologyEdgeView(props: EdgeProps<GraphEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  const e = data!.edge;
  const { highlight, store, ratesAvailable, marks, onSelectEdge } = useCanvas();
  const showLabels = useViewportStore((s) => s.transform[2] > 0.6);
  const targetStats = useNodeStats(store, e.target);
  const sourceStats = useNodeStats(store, e.source);
  const rate = ratesAvailable ? edgeRate(e, sourceStats, targetStats) : 0;
  const animation = flowAnimation(rate);
  // Shovel or federation link state, styled the same way (`terminated` and `error` are failures).
  const linkState = e.shovel?.state ?? e.federation?.status;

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
  const label = edgeLabel(e);
  const cls = edgeClassName(e);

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
            className={`tedge-label tedge-label--${e.kind}${linkState ? ` tedge-label--${linkState}` : ''} nodrag nopan`}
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
