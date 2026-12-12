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
  const right = Math.max(...nodes.map((node) => node.position.x + (node.width ?? 0)));
  const bottom = Math.max(...nodes.map((node) => node.position.y + (node.height ?? 0)));
  const left = Math.min(...nodes.map((node) => node.position.x));
  const top = Math.min(...nodes.map((node) => node.position.y));
  const zoom = Math.min(viewport.width / (right - left), viewport.height / (bottom - top));
  if (zoom >= minZoom) {
    return undefined;
  }
  const anchor = nodes.reduce((best, node) =>
    node.position.x + node.position.y < best.position.x + best.position.y ? node : best,
  );
  const maxX = anchor.position.x + viewport.width / minZoom;
  const maxY = anchor.position.y + viewport.height / minZoom;
  return nodes.filter(
    (node) =>
      node.position.x >= anchor.position.x &&
      node.position.y >= anchor.position.y &&
      node.position.x + (node.width ?? 0) <= maxX &&
      node.position.y + (node.height ?? 0) <= maxY,
  );
}
