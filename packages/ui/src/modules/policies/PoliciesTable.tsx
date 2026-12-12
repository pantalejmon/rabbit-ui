import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { Policy } from '@rabbit-ui/core/management/resources.dto';
import type { PolicyMatchRow } from '@rabbit-ui/core/policies/policy-matches.dto';
import { ManagedBadge } from '@platform/connections/ManagedByKubernetes';
import { Badge } from '@platform/ui/Badge';
import { Skeleton } from '@platform/ui/Skeleton';
import { APPLY_TO_LABEL } from './policy-definition.logic';
import type { JSX } from 'react';

export function PoliciesTable({
  policies,
  matchesOf,
  onEdit,
  emptyLabel,
  managedOf,
}: {
  policies: Policy[];
  /** The Kubernetes resource declaring a policy, if any. */
  managedOf: (policy: Policy) => ManagedObject | undefined;
  /** Undefined while the topology of the policy's vhost is loading. */
  matchesOf: (policy: Policy) => PolicyMatchRow[] | undefined;
  onEdit: (policy: Policy) => void;
  emptyLabel: string;
}): JSX.Element {
  if (policies.length === 0) {
    return <p className="panel__empty">{emptyLabel}</p>;
  }
  const sorted = [...policies].sort(
    (leftPolicy, rightPolicy) =>
      leftPolicy.vhost.localeCompare(rightPolicy.vhost) ||
      rightPolicy.priority - leftPolicy.priority,
  );
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Pattern</th>
            <th>Applies to</th>
            <th className="r">Priority</th>
            <th>Definition</th>
            <th className="r">Applied to</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((policy) => (
            <PolicyRow
              key={`${policy.vhost}/${policy.name}`}
              policy={policy}
              matches={matchesOf(policy)}
              onEdit={onEdit}
              managed={managedOf(policy)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PolicyRow({
  policy,
  matches,
  onEdit,
  managed,
}: {
  policy: Policy;
  managed: ManagedObject | undefined;
  matches: PolicyMatchRow[] | undefined;
  onEdit: (policy: Policy) => void;
}) {
  const applied = matches?.filter((match) => match.applied).length ?? 0;
  const overridden = (matches?.length ?? 0) - applied;
  return (
    <tr className="is-clickable" onClick={() => onEdit(policy)}>
      <td>
        <button className="link-button cell-primary" onClick={() => onEdit(policy)}>
          {policy.name}
        </button>{' '}
        <ManagedBadge object={managed} />
        <div className="cell-secondary">Virtual host {policy.vhost}</div>
      </td>
      <td className="mono">{policy.pattern}</td>
      <td className="text-2">{APPLY_TO_LABEL[policy['apply-to']] ?? policy['apply-to']}</td>
      <td className="r num">{policy.priority}</td>
      <td>
        <span className="badge-row">
          {Object.entries(policy.definition).map(([key, value]) => (
            <Badge key={key} className="mono">
              {key}: {typeof value === 'object' ? JSON.stringify(value) : String(value)}
            </Badge>
          ))}
        </span>
      </td>
      <td className="r num">
        {matches === undefined ? <Skeleton width="2ch" /> : applied}
        {overridden > 0 && <div className="cell-secondary text-warn">{overridden} overridden</div>}
      </td>
    </tr>
  );
}
