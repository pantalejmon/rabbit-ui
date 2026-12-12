import type { Policy } from '../management/resources.js';
import { displayName, type Topology } from '../topology/model.js';
import { appliesTo, matchPolicy } from './matching.js';

export interface PolicyMatchRow {
  nodeId: string;
  name: string;
  /** `exchange` or the queue type. */
  kind: string;
  /** True when this policy is the one RabbitMQ applies. */
  applied: boolean;
  /** The policy that wins instead, when `applied` is false. */
  overriddenBy?: string;
}

/**
 * Objects of the topology a policy's pattern and `apply-to` match, and whether it
 * actually applies – only the highest-priority match does. `others` are the other
 * policies of any vhost; only those of the policy's vhost compete.
 * An invalid pattern matches nothing.
 */
export function policyMatches(
  policy: Policy,
  others: readonly Policy[],
  topology: Topology,
): PolicyMatchRow[] {
  let pattern: RegExp;
  try {
    pattern = new RegExp(policy.pattern);
  } catch {
    return [];
  }
  const competing = others
    .filter((candidate) => candidate.vhost === policy.vhost && candidate.name !== policy.name)
    .concat(policy);
  const rows: PolicyMatchRow[] = [];
  for (const node of topology.nodes) {
    if (node.kind === 'remote' || node.missing || node.builtin || node.vhost !== policy.vhost) {
      continue;
    }
    const target = { kind: node.kind, name: node.name, queueType: node.type };
    if (!appliesTo(policy['apply-to'], target) || !pattern.test(node.name)) {
      continue;
    }
    const winner = matchPolicy(target, competing)?.policy.name;
    rows.push({
      nodeId: node.id,
      name: displayName(node),
      kind: node.kind === 'queue' ? node.type : 'exchange',
      applied: winner === policy.name,
      ...(winner && winner !== policy.name ? { overriddenBy: winner } : {}),
    });
  }
  return rows;
}
