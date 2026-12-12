import { fmtRate } from '@platform/format/format.util';
import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';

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
