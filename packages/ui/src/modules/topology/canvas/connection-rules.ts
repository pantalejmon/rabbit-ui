import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';

/** Whether a binding may start at `node`: a real exchange, not the default one. */
export function canStartBinding(node: TopologyNode): boolean {
  return node.kind === 'exchange' && node.name !== '' && !node.missing && !isCollapsed(node);
}

/** Whether a binding may end at `node`: a queue or an exchange that exists. */
export function canEndBinding(node: TopologyNode): boolean {
  return (node.kind === 'queue' || node.kind === 'exchange') && !node.missing && !isCollapsed(node);
}

/** Whether a binding may be drawn from `source` to `target` in edit mode. */
export function canBind(
  source: TopologyNode | undefined,
  target: TopologyNode | undefined,
): boolean {
  if (!source || !target || source.id === target.id) {
    return false;
  }
  return canStartBinding(source) && canEndBinding(target);
}
