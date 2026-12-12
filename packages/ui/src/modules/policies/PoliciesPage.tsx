import { managedKey } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import { useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { Policy } from '@rabbit-ui/core/management/resources.dto';
import { policyMatches } from '@rabbit-ui/core/policies/policy-matches.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { brokerApi } from '@platform/api/broker.api';
import { problemOf, problemText } from '@platform/api/http.util';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { useCurrent } from '@platform/shell/useCurrent';
import { useManagedObjects } from '@platform/connections/useManagedObjects';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { PageHeader } from '@platform/ui/PageHeader';
import { Panel } from '@platform/ui/Panel';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { policiesApi } from './policies.api';
import { PoliciesTable } from './PoliciesTable';
import { PolicyEditor, TOPOLOGY_SNAPSHOT_STALE_MS } from './PolicyEditor';
import type { JSX } from 'react';

type Kind = 'policies' | 'operator';

export function PoliciesPage({ connId }: { connId: string }): JSX.Element {
  const { vhost } = useCurrent();
  const queryClient = useQueryClient();
  const access = useWriteAccess(connId, 'policy.set');
  const [kind, setKind] = useState<Kind>('policies');
  const [editing, setEditing] = useState<Policy | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Policy | null>(null);
  const operator = kind === 'operator';

  const list = useQuery({
    queryKey: ['policies', connId, vhost],
    queryFn: () => policiesApi.list(connId, vhost),
  });
  const policies = (operator ? list.data?.operatorPolicies : list.data?.policies) ?? [];
  const topologyOf = useVhostTopologies(connId, policies);

  const remove = useMutation({
    mutationFn: (policy: Policy) => policiesApi.remove(connId, policy.vhost, policy.name, operator),
    onSuccess: async () => {
      setDeleting(null);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['policies', connId] });
    },
  });
  const kindLabel = operator ? 'operator policy' : 'policy';
  const managed = useManagedObjects(connId);
  const managedOf = (policy: Policy) =>
    managed.get(managedKey(operator ? 'operator-policy' : 'policy', policy.vhost, policy.name));

  return (
    <div className="page">
      <PageHeader
        title="Policies"
        description="Only the matching policy with the highest priority applies. Operator policies cap its limits; arguments set on the object itself take precedence over both."
        actions={
          <>
            <div className="segmented" role="group" aria-label="Policy kind">
              <button aria-pressed={!operator} onClick={() => setKind('policies')}>
                Policies
              </button>
              <button
                aria-pressed={operator}
                onClick={() => setKind('operator')}
                disabled={list.data && !list.data.operatorAvailable}
                title={
                  list.data && !list.data.operatorAvailable
                    ? 'Operator policies need an administrator user'
                    : undefined
                }
              >
                Operator policies
              </button>
            </div>
            <button
              className="btn btn--primary"
              disabled={!access.writable}
              title={access.reason}
              onClick={() => setEditing('new')}
            >
              <Plus /> New {kindLabel}
            </button>
          </>
        }
      />

      {list.isError && <ProblemNotice problem={problemOf(list.error)} />}

      <Panel title={operator ? 'Operator policies' : 'Policies'} meta={policies.length} flush>
        <PoliciesTable
          policies={policies}
          matchesOf={(policy) => {
            const topology = topologyOf(policy.vhost);
            return topology && policyMatches(policy, policies, topology);
          }}
          onEdit={setEditing}
          managedOf={managedOf}
          emptyLabel={
            list.isSuccess
              ? `No ${operator ? 'operator policies' : 'policies'} ${vhost ? 'in this virtual host' : 'yet'}.`
              : 'Loading…'
          }
        />
      </Panel>

      {editing && (
        <PolicyEditor
          key={editing === 'new' ? 'new' : `${editing.vhost}/${editing.name}`}
          connId={connId}
          operator={operator}
          existing={editing === 'new' ? undefined : editing}
          defaultVhost={vhost ?? '/'}
          others={policies}
          readOnly={!access.writable}
          managedBy={editing === 'new' ? undefined : managedOf(editing)}
          onClose={() => setEditing(null)}
          onDelete={editing === 'new' ? undefined : () => setDeleting(editing)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          options={{
            title: `Delete ${kindLabel} ${deleting.name}?`,
            body: <p>Objects it applied to fall back to the next matching policy, or to none.</p>,
            confirmLabel: `Delete ${kindLabel}`,
            typeToConfirm: requiresTypedConfirmation(access.environment)
              ? deleting.name
              : undefined,
            danger: true,
            managedBy: managedOf(deleting),
          }}
          busy={remove.isPending}
          error={remove.isError ? problemText(remove.error) : undefined}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting)}
        />
      )}
    </div>
  );
}

/** One topology snapshot per vhost that has policies – for the "applied to" column. */
function useVhostTopologies(connId: string, policies: Policy[]) {
  const vhosts = [...new Set(policies.map((policy) => policy.vhost))];
  const results = useQueries({
    queries: vhosts.map((vhost) => ({
      queryKey: ['topology-once', connId, vhost],
      queryFn: () => brokerApi.topology(connId, vhost),
      staleTime: TOPOLOGY_SNAPSHOT_STALE_MS,
    })),
  });
  return (vhost: string) => results[vhosts.indexOf(vhost)]?.data;
}
