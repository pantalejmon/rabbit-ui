import { Trash2 } from 'lucide-react';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator';
import type { Policy } from '@rabbit-ui/core/management/resources';
import type { PolicyMatchRow } from '@rabbit-ui/core/policies/policy-matches';
import { ManagedBadge } from '@platform/connections/ManagedByKubernetes';
import { Badge } from '@platform/ui/Badge';
import { Skeleton } from '@platform/ui/Skeleton';
import { APPLY_TO_LABEL } from './policy-definition';

export function PoliciesTable({
  policies,
  matchesOf,
  canWrite,
  onEdit,
  onDelete,
  emptyLabel,
  managedOf,
}: {
  policies: Policy[];
  /** The Kubernetes resource declaring a policy, if any. */
  managedOf: (policy: Policy) => ManagedObject | undefined;
  /** Undefined while the topology of the policy's vhost is loading. */
  matchesOf: (policy: Policy) => PolicyMatchRow[] | undefined;
  canWrite: boolean;
  onEdit: (policy: Policy) => void;
  onDelete: (policy: Policy) => void;
  emptyLabel: string;
}) {
  if (policies.length === 0) {
    return <p className="panel__empty">{emptyLabel}</p>;
  }
  const sorted = [...policies].sort(
    (a, b) => a.vhost.localeCompare(b.vhost) || b.priority - a.priority,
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
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((policy) => (
            <PolicyRow
              key={`${policy.vhost}/${policy.name}`}
              policy={policy}
              matches={matchesOf(policy)}
              canWrite={canWrite}
              onEdit={onEdit}
              onDelete={onDelete}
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
  canWrite,
  onEdit,
  onDelete,
  managed,
}: {
  policy: Policy;
  managed: ManagedObject | undefined;
  matches: PolicyMatchRow[] | undefined;
  canWrite: boolean;
  onEdit: (policy: Policy) => void;
  onDelete: (policy: Policy) => void;
}) {
  const applied = matches?.filter((m) => m.applied).length ?? 0;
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
      <td className="r" onClick={(e) => e.stopPropagation()}>
        <button
          className="btn btn--ghost btn--icon btn--sm"
          aria-label={`Delete ${policy.name}`}
          title={canWrite ? 'Delete' : undefined}
          disabled={!canWrite}
          onClick={() => onDelete(policy)}
        >
          <Trash2 />
        </button>
      </td>
    </tr>
  );
}
