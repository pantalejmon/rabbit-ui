import { brokerApi } from '@platform/api/broker.api';
import { problemText } from '@platform/api/http.util';
import { ManagedNotice } from '@platform/connections/ManagedByKubernetes';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { Policy } from '@rabbit-ui/core/management/resources.dto';
import { policyMatches } from '@rabbit-ui/core/policies/policy-matches.logic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useVhosts } from '@platform/connections/useVhosts';
import { DefinitionEditor } from './DefinitionEditor';
import { MatchPreview } from './MatchPreview';
import { policiesApi } from './policies.api';
import {
  APPLY_TO,
  APPLY_TO_LABEL,
  definitionFromRows,
  definitionRows,
  keysFor,
  patternError,
} from './policy-definition.logic';
import type { DefinitionRow } from './policy-definition.dto';
import type { JSX } from 'react';

export const TOPOLOGY_SNAPSHOT_STALE_MS = 15_000;

export function PolicyEditor({
  connId,
  operator,
  existing,
  defaultVhost,
  others,
  readOnly,
  managedBy,
  onClose,
  onDelete,
}: {
  connId: string;
  operator: boolean;
  existing: Policy | undefined;
  defaultVhost: string;
  /** Every other policy of the same kind – for the match preview. */
  others: Policy[];
  readOnly: boolean;
  /** The Kubernetes resource declaring the policy being edited. */
  managedBy?: ManagedObject | undefined;
  onClose: () => void;
  /** Asks to delete the policy being edited. */
  onDelete?: (() => void) | undefined;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [name, setName] = useState(existing?.name ?? '');
  const [vhost, setVhost] = useState(existing?.vhost ?? defaultVhost);
  const [pattern, setPattern] = useState(existing?.pattern ?? '^');
  const [applyTo, setApplyTo] = useState<string>(existing?.['apply-to'] ?? 'queues');
  const [priority, setPriority] = useState(String(existing?.priority ?? 0));
  const [rows, setRows] = useState<DefinitionRow[]>(() => definitionRows(existing?.definition));
  const vhosts = useVhosts(connId);
  const topology = useQuery({
    queryKey: ['topology-once', connId, vhost],
    queryFn: () => brokerApi.topology(connId, vhost),
    staleTime: TOPOLOGY_SNAPSHOT_STALE_MS,
  });

  const definition = useMemo(() => definitionFromRows(rows), [rows]);
  const regexError = patternError(pattern);
  const draft: Policy = {
    name: name || ' ',
    vhost,
    pattern,
    'apply-to': applyTo,
    priority: Number(priority) || 0,
    definition,
  };
  const matches = !regexError && topology.data ? policyMatches(draft, others, topology.data) : [];

  const save = useMutation({
    mutationFn: () =>
      policiesApi.save(
        connId,
        vhost,
        name,
        { pattern, 'apply-to': applyTo, priority: draft.priority, definition },
        operator,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['policies', connId] });
      onClose();
    },
  });
  const kindLabel = operator ? 'operator policy' : 'policy';

  return (
    <Drawer
      title={existing ? `Edit ${existing.name}` : `New ${kindLabel}`}
      subtitle={existing && `Virtual host ${existing.vhost}`}
      onClose={onClose}
      headerActions={
        existing &&
        onDelete && (
          <button
            className="btn btn--sm btn--danger-outline"
            onClick={onDelete}
            disabled={readOnly}
          >
            <Trash2 /> Delete
          </button>
        )
      }
      footer={
        <>
          {save.isError && <span className="field__error">{problemText(save.error)}</span>}
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            disabled={readOnly || !name || !!regexError || save.isPending}
            onClick={() => save.mutate()}
          >
            {existing ? 'Save changes' : `Create ${kindLabel}`}
          </button>
        </>
      }
    >
      {managedBy && <ManagedNotice object={managedBy} />}
      <fieldset className="plain-fieldset" disabled={readOnly}>
        <section className="form-section">
          <div className="form-grid">
            <Field label="Name">
              <input
                className="input input--mono"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={!!existing}
                autoFocus={!existing}
              />
            </Field>
            <Field label="Virtual host">
              <select
                className="input input--mono"
                value={vhost}
                onChange={(event) => setVhost(event.target.value)}
                disabled={!!existing}
              >
                {(vhosts.data ?? [{ name: vhost }]).map((vhost) => (
                  <option key={vhost.name}>{vhost.name}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Pattern"
              className="span-2"
              error={regexError}
              hint={
                !regexError &&
                (pattern.startsWith('^')
                  ? 'Regular expression on the object name.'
                  : 'Without ^ the pattern matches anywhere in the name.')
              }
            >
              <input
                className="input input--mono"
                value={pattern}
                onChange={(event) => setPattern(event.target.value)}
                aria-invalid={!!regexError}
              />
            </Field>
            <Field label="Applies to" className="span-2">
              <div className="segmented" role="group" aria-label="Applies to">
                {APPLY_TO.map((target) => (
                  <button
                    type="button"
                    key={target}
                    aria-pressed={applyTo === target}
                    onClick={() => setApplyTo(target)}
                  >
                    {APPLY_TO_LABEL[target]}
                  </button>
                ))}
              </div>
            </Field>
            <Field
              label="Priority"
              hint="Only the matching policy with the highest priority applies."
            >
              <input
                className="input input--mono"
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                inputMode="numeric"
              />
            </Field>
          </div>
        </section>
        <section className="form-section">
          <h3 className="form-section__title">Definition</h3>
          <DefinitionEditor rows={rows} keys={keysFor(applyTo, operator)} onChange={setRows} />
        </section>
      </fieldset>
      <MatchPreview matches={matches} loading={topology.isLoading} />
    </Drawer>
  );
}
