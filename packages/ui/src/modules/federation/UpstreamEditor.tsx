import { FieldIssues } from '@modules/shovels/editor/FieldIssues';
import { problemText } from '@platform/api/http.util';
import { ManagedNotice } from '@platform/connections/ManagedByKubernetes';
import { sectionHref } from '@platform/shell/navigation.logic';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { StatusDot } from '@platform/ui/StatusDot';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { UpstreamRow } from '@rabbit-ui/core/federation/overview.dto';
import type { UpstreamForm } from '@rabbit-ui/core/federation/upstream.dto';
import {
  emptyUpstreamForm,
  upstreamFormFromValue,
  upstreamValueFromForm,
  validateUpstream,
} from '@rabbit-ui/core/federation/upstream.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { hasErrors } from '@rabbit-ui/core/platform/form-issue.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { useVhosts } from '@platform/connections/useVhosts';
import { federationApi, federationQueryKey } from './federation.api';
import { linkLabel, linkTarget, linkTone } from './link-state.logic';
import { UpstreamFields } from './UpstreamFields';
import type { JSX } from 'react';

export function UpstreamEditor({
  connId,
  connection,
  connections,
  row,
  defaultVhost,
  readOnly,
  managedBy,
  onClose,
}: {
  connId: string;
  connection: ConnectionSummary | undefined;
  connections: readonly ConnectionSummary[];
  /** Existing upstream to edit; a new one without it. */
  row?: UpstreamRow | undefined;
  defaultVhost: string;
  readOnly: boolean;
  /** The Kubernetes resource declaring the upstream being edited. */
  managedBy?: ManagedObject | undefined;
  onClose: () => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<UpstreamForm>(() =>
    row
      ? upstreamFormFromValue(row.name, row.vhost, row.definition)
      : emptyUpstreamForm(defaultVhost),
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const issues = useMemo(() => validateUpstream(form), [form]);
  const vhosts = useVhosts(connId);

  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: federationQueryKey(connId) });
    onClose();
  };
  const save = useMutation({
    mutationFn: () =>
      federationApi.saveUpstream(connId, form.vhost, form.name.trim(), upstreamValueFromForm(form)),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (upstreamRow: UpstreamRow) =>
      federationApi.removeUpstream(connId, upstreamRow.vhost, upstreamRow.name),
    onSuccess: done,
  });

  return (
    <Drawer
      wide
      title={row ? row.name : 'New upstream'}
      subtitle={row && `Federation upstream in virtual host ${row.vhost}`}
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
            {save.isPending ? 'Saving…' : row ? 'Save upstream' : 'Create upstream'}
          </button>
        </>
      }
    >
      {managedBy && <ManagedNotice object={managedBy} />}
      <fieldset disabled={readOnly} className="plain-fieldset">
        <section className="form-section">
          <div className="form-grid">
            <Field label="Name">
              <input
                className="input input--mono"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                disabled={!!row}
                placeholder="from-eu"
                autoFocus={!row}
              />
              <FieldIssues issues={issues} field="name" />
            </Field>
            <Field label="Virtual host" hint="Where the federated exchanges and queues live.">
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
        <UpstreamFields
          form={form}
          onChange={setForm}
          issues={issues}
          connId={connId}
          connections={connections}
        />
      </fieldset>
      {row && <UpstreamUsage connId={connId} row={row} />}

      {confirmingDelete && row && (
        <ConfirmDialog
          options={{
            title: `Delete upstream ${row.name}?`,
            body: (
              <p>
                {row.links.length > 0
                  ? `Its ${row.links.length} ${row.links.length === 1 ? 'link stops' : 'links stop'}; messages already federated stay where they are.`
                  : 'Nothing federates from it right now.'}
              </p>
            ),
            confirmLabel: 'Delete upstream',
            managedBy,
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

/** What federates from the upstream: policies and their running links. */
function UpstreamUsage({ connId, row }: { connId: string; row: UpstreamRow }) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">Used by</h3>
      {row.policies.length === 0 ? (
        <p className="field__hint">
          No policy uses this upstream – federation starts once a policy sets{' '}
          <span className="mono">federation-upstream</span> to{' '}
          <span className="mono">{row.name}</span>, or names a set that lists it. Policies are on
          the <Link href={sectionHref(connId, 'policies')}>Policies</Link> page.
        </p>
      ) : (
        <ul className="fed-list">
          {row.policies.map((policy) => (
            <li key={policy.name}>
              Policy <span className="mono">{policy.name}</span>: {policy.applyTo} matching{' '}
              <span className="mono">{policy.pattern}</span>
              {policy.viaSet !== undefined && <> via set {policy.viaSet}</>}
            </li>
          ))}
        </ul>
      )}
      {row.links.length > 0 && (
        <ul className="fed-list">
          {row.links.map((link) => {
            const target = linkTarget(link);
            return (
              <li key={`${link.node}/${link.id}`}>
                <StatusDot tone={linkTone(link)} /> {target.kind}{' '}
                <span className="mono">{target.name}</span>: {linkLabel(link)}
                {link.error && <span className="text-err mono"> {link.error}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
