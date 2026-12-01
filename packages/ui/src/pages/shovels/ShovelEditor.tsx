import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plug, RotateCcw, Trash2, X } from 'lucide-react';
import {
  emptyShovelForm,
  explainShovelReason,
  hasErrors,
  shovelFormFromValue,
  shovelValueFromForm,
  validateShovel,
  type ConnectionSummary,
  type ShovelCheckResult,
  type ShovelForm,
  type ShovelRow,
} from '@rabbit-ui/core';
import { api, problemOf } from '../../lib/api';
import { fmtInt } from '../../lib/format';
import { Led, Notice, ProblemNotice, Tag } from '../../components/primitives';
import { EndpointEditor, Issues, localUri } from './EndpointEditor';

export const STATE_TONE = {
  running: 'ok',
  starting: 'warn',
  pending: 'warn',
  terminated: 'err',
  unknown: 'off',
} as const;

export function ShovelEditor({
  connId,
  connection,
  connections,
  row,
  cloneOf,
  defaultVhost,
  readOnly,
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
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const editing = !!row;
  const [form, setForm] = useState<ShovelForm>(() => {
    const base = row ?? cloneOf;
    if (base?.definition) {
      const f = shovelFormFromValue(base.name, base.vhost, base.definition);
      return cloneOf ? { ...f, name: `${f.name}-copy` } : f;
    }
    const empty = emptyShovelForm(defaultVhost);
    const here = localUri(defaultVhost);
    return { ...empty, src: { ...empty.src, uris: [here] }, dest: { ...empty.dest, uris: [here] } };
  });
  const [check, setCheck] = useState<ShovelCheckResult | null>(null);
  const [tab, setTab] = useState<'json' | 'rabbitmqctl' | 'curl'>('json');
  const issues = useMemo(() => validateShovel(form), [form]);
  const value = useMemo(() => shovelValueFromForm(form), [form]);
  const staticShovel = row?.type === 'static';
  const locked = readOnly || staticShovel || (editing && !row?.definition);

  const vhosts = useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => api.vhosts(connId),
    staleTime: 30_000,
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['shovels', connId] });

  const save = useMutation({
    mutationFn: () => api.saveShovel(connId, form.vhost, form.name.trim(), value),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  const runCheck = useMutation({
    mutationFn: () =>
      api.checkShovel(connId, {
        vhost: form.vhost,
        ...(editing ? { name: row!.name } : {}),
        value,
      }),
    onSuccess: setCheck,
  });
  const restart = useMutation({
    mutationFn: () => api.restartShovel(connId, row!.vhost, row!.name),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteShovel(connId, row!.vhost, row!.name),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  const confirmDelete = () => {
    const prod = connection?.environment === 'prod';
    if (prod) {
      const typed = prompt(`Production broker. Type the shovel name "${row!.name}" to delete it.`);
      if (typed === row!.name) remove.mutate();
    } else if (confirm(`Delete shovel "${row!.name}"? Messages already moved stay where they are.`))
      remove.mutate();
  };

  const explanation =
    row?.state === 'terminated' ? explainShovelReason(row.status?.reason) : undefined;
  const errors = issues.filter((i) => i.severity === 'error');
  const advice = issues.filter((i) => i.severity !== 'error' && !i.field.includes('.uris.'));

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside
        className="drawer drawer--wide"
        role="dialog"
        aria-modal="true"
        aria-label="Shovel editor"
      >
        <header className="drawer__header">
          <span className="panel__index">
            {editing ? (staticShovel ? 'STATIC' : 'EDIT') : 'NEW'}
          </span>
          <h2 className="mono">
            {editing ? row!.name : cloneOf ? `Clone of ${cloneOf.name}` : 'New shovel'}
          </h2>
          {row && (
            <Tag tone={row.state === 'unknown' ? undefined : STATE_TONE[row.state]}>
              <Led tone={STATE_TONE[row.state]} /> {row.state}
            </Tag>
          )}
          <span style={{ flex: 1 }} />
          {editing && !staticShovel && (
            <>
              <button
                className="btn btn--sm"
                onClick={() => restart.mutate()}
                disabled={readOnly || restart.isPending}
              >
                <RotateCcw size={12} className={restart.isPending ? 'spin' : undefined} /> Restart
              </button>
              <button
                className="btn btn--sm btn--danger"
                onClick={confirmDelete}
                disabled={readOnly}
              >
                <Trash2 size={12} /> Delete
              </button>
            </>
          )}
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="shovel-editor">
          <div className="shovel-editor__form">
            {row && <StatusBlock row={row} />}
            {explanation && (
              <Notice tone="err" title={explanation.title}>
                <ul className="hint-list">
                  {explanation.hints.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                {explanation.suggestCheck && (
                  <span className="muted">Run “Check connectivity” below to narrow it down.</span>
                )}
                <code>{row?.status?.reason}</code>
              </Notice>
            )}
            {staticShovel && (
              <Notice tone="info" title="Static shovel">
                <span className="muted">
                  Defined in the broker configuration file – it can only be changed there.
                </span>
              </Notice>
            )}
            {editing && !row?.definition && !staticShovel && (
              <Notice tone="warn" title="Definition not readable">
                <span className="muted">
                  Reading shovel definitions requires the "policymaker" tag.
                </span>
              </Notice>
            )}

            <fieldset disabled={locked} className="plain-fieldset">
              <div className="form-section">
                <span className="label">01 · Identity</span>
                <div className="form-grid">
                  <label className="field">
                    <span className="label">Name</span>
                    <input
                      className="input input--mono"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      disabled={editing}
                      placeholder="orders-to-archive"
                      autoFocus={!editing}
                    />
                    <Issues issues={issues} field="name" />
                  </label>
                  <label className="field">
                    <span className="label">Defined in vhost</span>
                    <select
                      className="input input--mono"
                      value={form.vhost}
                      onChange={(e) => setForm({ ...form, vhost: e.target.value })}
                      disabled={editing}
                    >
                      {!(vhosts.data ?? []).some((v) => v.name === form.vhost) && (
                        <option value={form.vhost}>{form.vhost}</option>
                      )}
                      {(vhosts.data ?? []).map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                    <span className="field__hint">
                      Where the definition lives – not necessarily where it reads from.
                    </span>
                  </label>
                </div>
              </div>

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

              <div className="form-section">
                <span className="label">04 · Delivery</span>
                <div className="field">
                  <span className="label">Acknowledgement</span>
                  <div className="segmented" role="group">
                    {(['on-confirm', 'on-publish', 'no-ack'] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        aria-pressed={form.ackMode === m}
                        onClick={() => setForm({ ...form, ackMode: m })}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <span className="field__hint">
                    {form.ackMode === 'on-confirm'
                      ? 'Safest: the source message is acked only after the destination confirmed it.'
                      : form.ackMode === 'on-publish'
                        ? 'Acked once published – faster, may lose messages if the destination fails.'
                        : 'Acked on delivery – fastest, loses messages on any failure.'}
                  </span>
                </div>
                <div className="form-grid">
                  <label className="field">
                    <span className="label">Prefetch</span>
                    <input
                      className="input input--mono"
                      inputMode="numeric"
                      value={form.src.prefetchCount ?? ''}
                      placeholder="1000"
                      onChange={(e) =>
                        setForm({
                          ...form,
                          src: {
                            ...form.src,
                            prefetchCount: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                    />
                    <Issues issues={issues} field="src.prefetchCount" />
                  </label>
                  <label className="field">
                    <span className="label">Reconnect delay (s)</span>
                    <input
                      className="input input--mono"
                      inputMode="numeric"
                      value={form.reconnectDelay ?? ''}
                      placeholder="5"
                      onChange={(e) =>
                        setForm({
                          ...form,
                          reconnectDelay: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                    />
                  </label>
                  <div className="field span-2">
                    <span className="label">Stop after</span>
                    <div className="segmented" role="group">
                      <button
                        type="button"
                        aria-pressed={form.src.deleteAfter === 'never'}
                        onClick={() =>
                          setForm({ ...form, src: { ...form.src, deleteAfter: 'never' } })
                        }
                      >
                        never
                      </button>
                      <button
                        type="button"
                        aria-pressed={form.src.deleteAfter === 'queue-length'}
                        onClick={() =>
                          setForm({ ...form, src: { ...form.src, deleteAfter: 'queue-length' } })
                        }
                      >
                        current queue length
                      </button>
                      <button
                        type="button"
                        aria-pressed={typeof form.src.deleteAfter === 'number'}
                        onClick={() =>
                          setForm({ ...form, src: { ...form.src, deleteAfter: 1000 } })
                        }
                      >
                        n messages
                      </button>
                    </div>
                    {typeof form.src.deleteAfter === 'number' && (
                      <input
                        className="input input--mono"
                        style={{ width: 160 }}
                        inputMode="numeric"
                        value={form.src.deleteAfter}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            src: { ...form.src, deleteAfter: Number(e.target.value) },
                          })
                        }
                      />
                    )}
                    <Issues issues={issues} field="src.deleteAfter" />
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={form.dest.addForwardHeaders}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dest: { ...form.dest, addForwardHeaders: e.target.checked },
                        })
                      }
                    />
                    Add forwarding headers
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={form.dest.addTimestampHeader}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dest: { ...form.dest, addTimestampHeader: e.target.checked },
                        })
                      }
                    />
                    Add timestamp header
                  </label>
                </div>
              </div>
            </fieldset>
          </div>

          <div className="shovel-editor__side">
            <section>
              <div className="label side-title">
                <span>Review</span>
                <span>
                  {errors.length
                    ? `${errors.length} error${errors.length > 1 ? 's' : ''}`
                    : 'valid'}
                </span>
              </div>
              {errors.length === 0 && advice.length === 0 && (
                <p className="faint small">No problems found.</p>
              )}
              <div className="sim-steps">
                {[...errors, ...advice].map((i, n) => (
                  <div key={n}>
                    <Led
                      tone={
                        i.severity === 'error' ? 'err' : i.severity === 'warning' ? 'warn' : 'info'
                      }
                    />
                    <span>{i.message}</span>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <div className="label side-title">
                <span>Connectivity</span>
                <button
                  className="btn btn--sm"
                  onClick={() => runCheck.mutate()}
                  disabled={runCheck.isPending}
                >
                  <Plug size={12} className={runCheck.isPending ? 'spin' : undefined} />{' '}
                  {runCheck.isPending ? 'Checking…' : 'Check'}
                </button>
              </div>
              {!check && !runCheck.isError && (
                <p className="faint small">
                  Connects to both ends and looks for the queue / exchange. Nothing is created.
                </p>
              )}
              {runCheck.isError && <ProblemNotice problem={problemOf(runCheck.error)} />}
              {check && (
                <>
                  <div className="sim-steps">
                    {check.steps.map((s, n) => (
                      <div key={n}>
                        <Led
                          tone={
                            s.status === 'ok'
                              ? 'ok'
                              : s.status === 'fail'
                                ? 'err'
                                : s.status === 'warn'
                                  ? 'warn'
                                  : 'off'
                          }
                        />
                        <span>
                          <span className="label" style={{ marginRight: 6 }}>
                            {s.endpoint === 'source' ? 'src' : 'dest'}
                          </span>
                          {s.message}
                          {s.hint && <span className="faint small block">{s.hint}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="faint small" style={{ marginTop: 'var(--space-2)' }}>
                    {check.note}
                  </p>
                </>
              )}
            </section>

            <section>
              <div className="label side-title">
                <span>Definition</span>
                <div className="segmented" role="tablist">
                  {(['json', 'rabbitmqctl', 'curl'] as const).map((t) => (
                    <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <Preview tab={tab} form={form} value={value} connection={connection} />
            </section>
          </div>
        </div>

        <footer className="drawer__footer">
          {save.isError && (
            <span className="field__error" style={{ flex: 1 }}>
              {saveErrorText(save.error)}
            </span>
          )}
          <span style={{ flex: save.isError ? 0 : 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            onClick={() => save.mutate()}
            disabled={locked || hasErrors(issues) || save.isPending}
            title={readOnly ? 'Read-only connection' : undefined}
          >
            {save.isPending ? 'Saving…' : editing ? 'Save & restart' : 'Create shovel'}
          </button>
        </footer>
      </aside>
    </>
  );
}

function saveErrorText(e: unknown): string {
  const p = problemOf(e);
  const details = Array.isArray(p.details)
    ? (p.details as Array<{ message?: string }>).map((d) => d.message).filter(Boolean)
    : [];
  return details.length ? details.join(' · ') : p.message;
}

function StatusBlock({ row }: { row: ShovelRow }) {
  const s = row.status;
  if (!s) return null;
  return (
    <div
      className="mini-stats"
      style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 'var(--space-4)' }}
    >
      <div>
        <span className="label">forwarded</span>
        <b>{s.forwarded !== undefined ? fmtInt(s.forwarded) : '—'}</b>
      </div>
      <div>
        <span className="label">pending</span>
        <b>{s.pending !== undefined ? fmtInt(s.pending) : '—'}</b>
      </div>
      <div>
        <span className="label">remaining</span>
        <b>
          {s.remaining === 'unlimited'
            ? '∞'
            : s.remaining !== undefined
              ? fmtInt(s.remaining)
              : '—'}
        </b>
      </div>
      <div>
        <span className="label">node</span>
        <b style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>{s.node ?? '—'}</b>
      </div>
    </div>
  );
}

function shellQuote(s: string) {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function Preview({
  tab,
  form,
  value,
  connection,
}: {
  tab: 'json' | 'rabbitmqctl' | 'curl';
  form: ShovelForm;
  value: Record<string, unknown>;
  connection: ConnectionSummary | undefined;
}) {
  const json = JSON.stringify(value, null, 2);
  const compact = JSON.stringify(value);
  const name = form.name || '<name>';
  const text =
    tab === 'json'
      ? json
      : tab === 'rabbitmqctl'
        ? `rabbitmqctl set_parameter shovel ${shellQuote(name)} \\\n  ${shellQuote(compact)} \\\n  -p ${shellQuote(form.vhost)}`
        : `curl -u ${connection?.auth.type === 'basic' ? connection.auth.username : 'user'}:*** \\\n  -X PUT -H 'content-type: application/json' \\\n  ${connection?.managementUrl.replace(/\/$/, '') ?? 'http://localhost:15672'}/api/parameters/shovel/${encodeURIComponent(form.vhost)}/${encodeURIComponent(name)} \\\n  -d ${shellQuote(JSON.stringify({ value }))}`;
  return (
    <div className="code-wrap">
      <pre className="code-block">{text}</pre>
      <button
        className="btn btn--ghost btn--icon btn--sm code-copy"
        onClick={() => void navigator.clipboard?.writeText(text)}
        aria-label="Copy"
      >
        <Copy size={12} />
      </button>
      {text.includes('***') && (
        <p className="faint small">
          Passwords are shown as *** – rabbit-ui never sends them to the browser.
        </p>
      )}
    </div>
  );
}
