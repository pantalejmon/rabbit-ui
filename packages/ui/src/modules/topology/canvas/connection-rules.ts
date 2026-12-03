import { isCollapsed } from '@rabbit-ui/core/topology/grouping';
import type { TopologyNode } from '@rabbit-ui/core/topology/model';

/** Whether a binding may be drawn from `source` to `target` in edit mode. */
export function canBind(
  source: TopologyNode | undefined,
  target: TopologyNode | undefined,
): boolean {
  if (!source || !target || source.id === target.id) {
    return false;
  }
  const sourceOk =
    source.kind === 'exchange' && source.name !== '' && !source.missing && !isCollapsed(source);
  const targetOk =
    (target.kind === 'queue' || target.kind === 'exchange') &&
    !target.missing &&
    !isCollapsed(target);
  return sourceOk && targetOk;
}
