import { FieldIssues } from '@modules/shovels/editor/FieldIssues';
import { problemText } from '@platform/api/http.util';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { UpstreamSetRow } from '@rabbit-ui/core/federation/overview.dto';
import type {
  UpstreamSetForm,
  UpstreamSetMember,
} from '@rabbit-ui/core/federation/upstream-set.dto';
import {
  emptyUpstreamSetForm,
  upstreamSetFormFromValue,
  upstreamSetValueFromForm,
  validateUpstreamSet,
} from '@rabbit-ui/core/federation/upstream-set.logic';
import { hasErrors } from '@rabbit-ui/core/platform/form-issue.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useVhosts } from '@platform/connections/useVhosts';
import { federationApi, federationQueryKey } from './federation.api';
import type { JSX } from 'react';

const NEW_MEMBER: UpstreamSetMember = { upstream: '', exchange: '', queue: '', extra: {} };

export function UpstreamSetEditor({
  connId,
  connection,
  row,
  upstreamsByVhost,
  defaultVhost,
  readOnly,
  onClose,
}: {
  connId: string;
  connection: ConnectionSummary | undefined;
  /** Existing set to edit; a new one without it. */
  row?: UpstreamSetRow | undefined;
  /** Names of the upstreams in each vhost, for the member pickers and validation. */
  upstreamsByVhost: (vhost: string) => string[];
  defaultVhost: string;
  readOnly: boolean;
  onClose: () => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<UpstreamSetForm>(() =>
    row
      ? upstreamSetFormFromValue(row.name, row.vhost, row.definition)
      : emptyUpstreamSetForm(defaultVhost),
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const upstreams = upstreamsByVhost(form.vhost);
  const issues = validateUpstreamSet(form, upstreams);
  const vhosts = useVhosts(connId);
  const setMember = (position: number, patch: Partial<UpstreamSetMember>) =>
    setForm({
      ...form,
      members: form.members.map((member, index) =>
        index === position ? { ...member, ...patch } : member,
      ),
    });

  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: federationQueryKey(connId) });
    onClose();
  };
  const save = useMutation({
    mutationFn: () =>
      federationApi.saveSet(connId, form.vhost, form.name.trim(), upstreamSetValueFromForm(form)),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (setRow: UpstreamSetRow) =>
      federationApi.removeSet(connId, setRow.vhost, setRow.name),
    onSuccess: done,
  });

  return (
    <Drawer
      title={row ? row.name : 'New upstream set'}
      subtitle={row && `Upstream set in virtual host ${row.vhost}`}
      onClose={onClose}
      headerActions={
        row && (
          <button
            className="btn btn--sm btn--danger-outline"
            onClick={() => setConfirmingDelete(true)}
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
            onClick={() => save.mutate()}
            disabled={readOnly || hasErrors(issues) || save.isPending}
            title={readOnly ? 'This connection is read-only' : undefined}
          >
            {save.isPending ? 'Saving…' : row ? 'Save set' : 'Create set'}
          </button>
        </>
      }
    >
      <fieldset disabled={readOnly} className="plain-fieldset">
        <section className="form-section">
          <div className="form-grid">
            <Field label="Name">
              <input
                className="input input--mono"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                disabled={!!row}
                placeholder="europe"
                autoFocus={!row}
              />
              <FieldIssues issues={issues} field="name" />
            </Field>
            <Field label="Virtual host">
              <select
                className="input input--mono"
                value={form.vhost}
                onChange={(event) => setForm({ ...form, vhost: event.target.value })}
                disabled={!!row}
              >
                {!(vhosts.data ?? []).some((vhost) => vhost.name === form.vhost) && (
                  <option value={form.vhost}>{form.vhost}</option>
                )}
                {(vhosts.data ?? []).map((vhost) => (
                  <option key={vhost.name} value={vhost.name}>
                    {vhost.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>
        <section className="form-section">
          <h3 className="form-section__title">Upstreams</h3>
          <p className="field__hint">
            A policy with <span className="mono">federation-upstream-set</span> federates from all
            of them. Exchange and queue override the upstream&apos;s own for this set.
          </p>
          <datalist id="fed-upstream-names">
            {upstreams.map((upstream) => (
              <option key={upstream} value={upstream} />
            ))}
          </datalist>
          {form.members.map((member, position) => (
            <div key={position}>
              <div className="fed-member">
                <input
                  className="input input--mono"
                  aria-label={`Upstream ${position + 1}`}
                  list="fed-upstream-names"
                  value={member.upstream}
                  placeholder="Upstream"
                  onChange={(event) => setMember(position, { upstream: event.target.value })}
                />
                <input
                  className="input input--mono"
                  aria-label={`Exchange of upstream ${position + 1}`}
                  value={member.exchange}
                  placeholder="Exchange"
                  onChange={(event) => setMember(position, { exchange: event.target.value })}
                />
                <input
                  className="input input--mono"
                  aria-label={`Queue of upstream ${position + 1}`}
                  value={member.queue}
                  placeholder="Queue"
                  onChange={(event) => setMember(position, { queue: event.target.value })}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--icon"
                  aria-label={`Remove upstream ${position + 1}`}
                  title="Remove"
                  onClick={() =>
                    setForm({
                      ...form,
                      members: form.members.filter((_, index) => index !== position),
                    })
                  }
                >
                  <Trash2 />
                </button>
              </div>
              <FieldIssues issues={issues} field={`members.${position}`} />
            </div>
          ))}
          <FieldIssues
            issues={issues.filter((issue) => issue.field === 'members')}
            field="members"
          />
          <div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setForm({ ...form, members: [...form.members, NEW_MEMBER] })}
            >
              <Plus /> Add upstream
            </button>
          </div>
        </section>
      </fieldset>

      {confirmingDelete && row && (
        <ConfirmDialog
          options={{
            title: `Delete upstream set ${row.name}?`,
            body: (
              <p>
                {row.policies.length > 0
                  ? `Policies naming it (${row.policies.map((policy) => policy.name).join(', ')}) stop federating.`
                  : 'No policy uses it.'}
              </p>
            ),
            confirmLabel: 'Delete set',
            typeToConfirm: requiresTypedConfirmation(connection?.environment)
              ? row.name
              : undefined,
            danger: true,
          }}
          busy={remove.isPending}
          error={remove.isError ? problemText(remove.error) : undefined}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => remove.mutate(row)}
        />
      )}
    </Drawer>
  );
}
