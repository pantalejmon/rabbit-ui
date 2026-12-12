import type { NodeStats } from './model.dto.js';

function sameStats(left: NodeStats, right: NodeStats): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]) as Set<keyof NodeStats>;
  for (const key of keys) {
    if (left[key] !== right[key]) {
      return false;
    }
  }
  return true;
}

/**
 * The stats that changed since `previous` – what a tick of the live topology sends
 * (docs/topology.md#live-updates). A node new since then counts as changed; a node gone is a
 * structure change, which a full topology event carries.
 */
export function changedStats(
  previous: Readonly<Record<string, NodeStats>>,
  next: Readonly<Record<string, NodeStats>>,
): Record<string, NodeStats> {
  const changed: Record<string, NodeStats> = {};
  for (const [id, stats] of Object.entries(next)) {
    const before = previous[id];
    if (!before || !sameStats(before, stats)) {
      changed[id] = stats;
    }
  }
  return changed;
}
