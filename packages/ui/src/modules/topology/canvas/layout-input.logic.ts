/**
 * The edges that shape the layout. The default exchange's implicit bindings – one per queue –
 * are drawn but left out: a thousand edges into one node made ELK run for minutes instead of
 * seconds (docs/topology.md#layout); the default exchange is then laid out on its own.
 */
export function layoutEdges<TEdge extends { implicit?: boolean | undefined }>(
  edges: readonly TEdge[],
): TEdge[] {
  return edges.filter((edge) => !edge.implicit);
}

/** The canvas draws labels in 11 px monospace, at most 200 px wide (`.tedge-label`). */
const LABEL_CHAR_PX = 6.8;
const LABEL_CHROME_PX = 14;
const LABEL_MAX_PX = 200;
/** Space left between a label and the cards on either side. */
const LABEL_MARGIN_PX = 16;
export const MIN_LAYER_SPACING_PX = 110;
/**
 * Wider gaps shrink the fitted zoom, and labels hide below 60 % – a full 200 px label would take
 * them away from the default view of a small vhost. Longer labels are cut to fit instead.
 */
export const MAX_LAYER_SPACING_PX = 150;

/**
 * The gap between layers: an edge's label sits halfway between its cards, so the gap grows with
 * the widest label, between the minimum and `MAX_LAYER_SPACING_PX`.
 */
export function layerSpacing(labels: ReadonlyArray<string | undefined>): number {
  const longest = Math.max(0, ...labels.map((label) => label?.length ?? 0));
  const labelPx = Math.min(longest * LABEL_CHAR_PX + LABEL_CHROME_PX, LABEL_MAX_PX);
  const wanted = longest === 0 ? 0 : Math.ceil(labelPx + 2 * LABEL_MARGIN_PX);
  return Math.min(MAX_LAYER_SPACING_PX, Math.max(MIN_LAYER_SPACING_PX, wanted));
}

/**
 * How wide a label may be in a gap of `spacing`: one that is longer ends in an ellipsis (its
 * full text is the tooltip) rather than disappearing under the next card.
 */
export function labelMaxPx(spacing: number): number {
  return Math.min(LABEL_MAX_PX, spacing - 2 * LABEL_MARGIN_PX);
}
