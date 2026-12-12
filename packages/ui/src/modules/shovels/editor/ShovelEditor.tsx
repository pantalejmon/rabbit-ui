import { problemText } from '@platform/api/http.util';
import { ManagedNotice } from '@platform/connections/ManagedByKubernetes';
import { Badge } from '@platform/ui/Badge';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { StatusDot } from '@platform/ui/StatusDot';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { hasErrors } from '@rabbit-ui/core/platform/form-issue.logic';
import type { ShovelForm } from '@rabbit-ui/core/shovels/form.dto';
import {
  emptyShovelForm,
  shovelFormFromValue,
  shovelValueFromForm,
} from '@rabbit-ui/core/shovels/form.logic';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { validateShovel } from '@rabbit-ui/core/shovels/validation.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useVhosts } from '@platform/connections/useVhosts';
import { localUri } from '../endpoint-uri.logic';
import { isStarting, STATE_LABEL, STATE_TONE } from '../shovel-state.logic';
import { shovelsApi } from '../shovels.api';
import { DefinitionPreview } from './DefinitionPreview';
import { DeliverySection } from './DeliverySection';
import { EndpointEditor } from './EndpointEditor';
import { FieldIssues } from './FieldIssues';
import { ConnectivityCheck, ShovelReview } from './ShovelReview';
import { ShovelStatus } from './ShovelStatus';
import type { JSX } from 'react';

function initialForm(
  base: ShovelRow | undefined,
  clone: boolean,
  defaultVhost: string,
): ShovelForm {
  if (base?.definition) {
    const form = shovelFormFromValue(base.name, base.vhost, base.definition);
    return clone ? { ...form, name: `${form.name}-copy` } : form;
  }
  const empty = emptyShovelForm(defaultVhost);
  const here = localUri(defaultVhost);
  return { ...empty, src: { ...empty.src, uris: [here] }, dest: { ...empty.dest, uris: [here] } };
}

export function ShovelEditor({
  connId,
  connection,
  connections,
  row,
  cloneOf,
  defaultVhost,
  readOnly,
  managedBy,
  onClose,
}: {
  connId: string;
  connection: ConnectionSummary | undefined;
  connections: readonly ConnectionSummary[];
  /** Existing shovel to edit. */
  row?: ShovelRow | undefined;
  /** Start a new shovel from this one's definition. */
  cloneOf?: ShovelRow | undefined;
  defaultVhost: string;
  readOnly: boolean;
  /** The Kubernetes resource declaring the shovel being edited. */
  managedBy?: ManagedObject | undefined;
  onClose: () => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const editing = !!row;
  const [form, setForm] = useState<ShovelForm>(() =>
    initialForm(row ?? cloneOf, !!cloneOf, defaultVhost),
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const issues = useMemo(() => validateShovel(form), [form]);
  const value = useMemo(() => shovelValueFromForm(form), [form]);
  const vhosts = useVhosts(connId);
  const locked = readOnly || row?.type === 'static' || (editing && !row?.definition);
  const manageable = editing && row?.type === 'dynamic';

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['shovels', connId] });
  const save = useMutation({
    mutationFn: () => shovelsApi.save(connId, form.vhost, form.name.trim(), value),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  const restart = useMutation({
    mutationFn: (shovelRow: ShovelRow) =>
      shovelsApi.restart(connId, shovelRow.vhost, shovelRow.name),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (shovelRow: ShovelRow) =>
      shovelsApi.remove(connId, shovelRow.vhost, shovelRow.name),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  return (
    <Drawer
      wide
      flush
      title={row ? row.name : cloneOf ? `Copy of ${cloneOf.name}` : 'New shovel'}
      subtitle={row && `Virtual host ${row.vhost}`}
      onClose={onClose}
      headerActions={
        row && (
          <>
            <Badge tone={STATE_TONE[row.state]}>
              <StatusDot tone={STATE_TONE[row.state]} pulse={isStarting(row.state)} />{' '}
              {STATE_LABEL[row.state]}
            </Badge>
            {manageable && (
              <>
                <button
                  className="btn btn--sm"
                  onClick={() => restart.mutate(row)}
                  disabled={readOnly || restart.isPending}
                >
                  <RotateCcw className={restart.isPending ? 'spin' : undefined} /> Restart
                </button>
                <button
                  className="btn btn--sm btn--danger-outline"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={readOnly}
                >
                  <Trash2 /> Delete
                </button>
              </>
            )}
          </>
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
            disabled={locked || hasErrors(issues) || save.isPending}
            title={readOnly ? 'This connection is read-only' : undefined}
          >
            {save.isPending ? 'Saving…' : editing ? 'Save and restart' : 'Create shovel'}
          </button>
        </>
      }
    >
      <div className="shovel-editor">
        <div className="shovel-editor__form">
          {managedBy && <ManagedNotice object={managedBy} />}
          {row && <ShovelStatus row={row} />}
          <fieldset disabled={locked} className="plain-fieldset">
            <section className="form-section">
              <div className="form-grid">
                <Field label="Name">
                  <input
                    className="input input--mono"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    disabled={editing}
                    placeholder="orders-to-archive"
                    autoFocus={!editing}
                  />
                  <FieldIssues issues={issues} field="name" />
                </Field>
                <Field
                  label="Virtual host"
                  hint="Where the definition lives, not necessarily where it reads from."
                >
                  <select
                    className="input input--mono"
                    value={form.vhost}
                    onChange={(event) => setForm({ ...form, vhost: event.target.value })}
                    disabled={editing}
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
            <EndpointEditor
              side="src"
              value={form.src}
              onChange={(src) => setForm({ ...form, src })}
              connId={connId}
              connections={connections}
              issues={issues}
            />
            <EndpointEditor
              side="dest"
              value={form.dest}
              onChange={(dest) => setForm({ ...form, dest })}
              connId={connId}
              connections={connections}
              issues={issues}
            />
            <DeliverySection form={form} onChange={setForm} issues={issues} />
          </fieldset>
        </div>
        <aside className="shovel-editor__side" aria-label="Review">
          <ShovelReview issues={issues} />
          <ConnectivityCheck
            connId={connId}
            runOnOpen={row?.state === 'terminated'}
            request={{ vhost: form.vhost, ...(row ? { name: row.name } : {}), value }}
          />
          <DefinitionPreview
            name={form.name}
            vhost={form.vhost}
            value={value}
            connection={connection}
          />
        </aside>
      </div>

      {confirmingDelete && row && (
        <ConfirmDialog
          options={{
            title: `Delete shovel ${row.name}?`,
            body: <p>Messages it already moved stay where they are.</p>,
            confirmLabel: 'Delete shovel',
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
