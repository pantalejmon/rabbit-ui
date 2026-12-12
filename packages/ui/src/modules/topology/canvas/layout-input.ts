/**
 * The edges that shape the layout. The default exchange's implicit bindings – one per queue –
 * are drawn but left out: a thousand edges into one node made ELK run for minutes instead of
 * seconds (docs/topology.md#layout); the default exchange is then laid out on its own.
 */
export function layoutEdges<E extends { implicit?: boolean | undefined }>(
  edges: readonly E[],
): E[] {
  return edges.filter((e) => !e.implicit);
}
