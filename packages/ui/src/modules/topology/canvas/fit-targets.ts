import type { GraphNode } from './node-model';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * The nodes the first view fits to. A graph that fits at `minZoom` is shown whole (`undefined`:
 * all nodes). A bigger one would be centred at `minZoom` – and the middle of a large layered
 * layout is often empty space – so the view starts where the flow starts instead: the node
 * nearest the top-left corner and what fits around it at `minZoom` (docs/topology.md#layout).
 */
export function fitTargets(
  nodes: readonly GraphNode[],
  viewport: ViewportSize,
  minZoom: number,
): GraphNode[] | undefined {
  if (nodes.length === 0 || viewport.width <= 0 || viewport.height <= 0) {
    return undefined;
  }
  const right = Math.max(...nodes.map((n) => n.position.x + (n.width ?? 0)));
  const bottom = Math.max(...nodes.map((n) => n.position.y + (n.height ?? 0)));
  const left = Math.min(...nodes.map((n) => n.position.x));
  const top = Math.min(...nodes.map((n) => n.position.y));
  const zoom = Math.min(viewport.width / (right - left), viewport.height / (bottom - top));
  if (zoom >= minZoom) {
    return undefined;
  }
  const anchor = nodes.reduce((best, n) =>
    n.position.x + n.position.y < best.position.x + best.position.y ? n : best,
  );
  const maxX = anchor.position.x + viewport.width / minZoom;
  const maxY = anchor.position.y + viewport.height / minZoom;
  return nodes.filter(
    (n) =>
      n.position.x >= anchor.position.x &&
      n.position.y >= anchor.position.y &&
      n.position.x + (n.width ?? 0) <= maxX &&
      n.position.y + (n.height ?? 0) <= maxY,
  );
}
