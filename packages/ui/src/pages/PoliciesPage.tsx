import { useMemo, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  POLICY_KEYS,
  appliesTo,
  coerceArg,
  displayName,
  matchPolicy,
  requiresTypedConfirmation,
  type Policy,
  type Topology,
} from '@rabbit-ui/core';
import { useCurrent } from '../app/Shell';
import { api, problemOf } from '../lib/api';
import { useWriteAccess } from '../lib/access';
import { ConfirmDialog } from '../components/Confirm';
import { Drawer } from '../components/Drawer';
import { Led, Notice, Panel, ProblemNotice, Tag } from '../components/primitives';

type Kind = 'policies' | 'operator';
const APPLY_TO = [
  'queues',
  'exchanges',
  'all',
  'classic_queues',
  'quorum_queues',
  'streams',
] as const;

function defSummary(d: Record<string, unknown>) {
  return Object.entries(d).map(([k, v]) => (
    <Tag key={k} plain>
      {k}={typeof v === 'object' ? JSON.stringify(v) : String(v)}
    </Tag>
  ));
}

/** Objects a policy matches, and whether it actually wins against the others. */
function matchesFor(policy: Policy, all: Policy[], t: Topology | undefined) {
  if (!t) return undefined;
  const sameVhost = all
    .filter((p) => p.vhost === policy.vhost && p.name !== policy.name)
    .concat(policy);
  const out: Array<{ id: string; name: string; kind: string; wins: boolean; winner?: string }> = [];
  let re: RegExp;
  try {
    re = new RegExp(policy.pattern);
  } catch {
    return [];
  }
  for (const n of t.nodes) {
    if (n.kind === 'remote' || n.missing || n.builtin) continue;
    const target = { kind: n.kind, name: n.name, queueType: n.type } as const;
    if (!appliesTo(policy['apply-to'], target) || !re.test(n.name)) continue;
    const m = matchPolicy(target, sameVhost);
    out.push({
      id: n.id,
      name: displayName(n),
      kind: n.kind === 'queue' ? n.type : 'exchange',
      wins: m?.policy.name === policy.name,
      ...(m && m.policy.name !== policy.name ? { winner: m.policy.name } : {}),
    });
  }
  return out;
}

export function PoliciesPage({ connId }: { connId: string }) {
  const { vhost } = useCurrent();
  const qc = useQueryClient();
  const access = useWriteAccess(connId);
  const [kind, setKind] = useState<Kind>('policies');
  const [editing, setEditing] = useState<Policy | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Policy | null>(null);

  const list = useQuery({
    queryKey: ['policies', connId, vhost],
    queryFn: () => api.policies(connId, vhost),
  });
  const rows = (kind === 'policies' ? list.data?.policies : list.data?.operatorPolicies) ?? [];
  const vhostsShown = [...new Set(rows.map((p) => p.vhost).concat(vhost ? [vhost] : []))];
  const topologies = useQueries({
    queries: vhostsShown.map((v) => ({
      queryKey: ['topology-once', connId, v],
      queryFn: () => api.topology(connId, v),
      staleTime: 15_000,
    })),
  });
  const topoByVhost = new Map(vhostsShown.map((v, i) => [v, topologies[i]?.data]));

  const remove = useMutation({
    mutationFn: (p: Policy) => api.deletePolicy(connId, p.vhost, p.name, kind === 'operator'),
    onSuccess: async () => {
      setDeleting(null);
      await qc.invalidateQueries({ queryKey: ['policies', connId] });
    },
  });

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="page-header__crumbs">
            <b>{connId}</b> / {vhost ?? 'all vhosts'} / policies
          </div>
          <h1 className="page-header__title">
            Policies{' '}
            <small>
              {rows.length} {kind === 'operator' ? 'operator policies' : 'policies'}
            </small>
          </h1>
        </div>
        <div className="page-header__actions">
          <div className="segmented" role="tablist">
            <button aria-pressed={kind === 'policies'} onClick={() => setKind('policies')}>
              policies
            </button>
            <button
              aria-pressed={kind === 'operator'}
              onClick={() => setKind('operator')}
              disabled={list.data && !list.data.operatorAvailable}
            >
              operator policies
            </button>
          </div>
          <button
            className="btn btn--primary"
            disabled={!access.writable}
            title={access.reason}
            onClick={() => setEditing('new')}
          >
            <Plus size={14} /> New {kind === 'operator' ? 'operator policy' : 'policy'}
          </button>
        </div>
      </header>

      <Notice
        tone="info"
        title="Only one policy applies to an object – the one with the highest priority."
      >
        <span className="muted">
          Definitions are not merged. Operator policies are applied on top and win for the limits
          they set (the stricter value is used). Arguments set on a queue or exchange take
          precedence over both.
        </span>
      </Notice>
      {list.isError && <ProblemNotice problem={problemOf(list.error)} />}

      <Panel
        index="01"
        title={kind === 'operator' ? 'Operator policies' : 'Policies'}
        meta={`${rows.length} total`}
        flush
      >
        <div className="table-wrap">
          <table className="table shovel-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Pattern</th>
                <th>Applies to</th>
                <th className="r">Prio</th>
                <th>Definition</th>
                <th className="r">Matches</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows
                .slice()
                .sort((a, b) => a.vhost.localeCompare(b.vhost) || b.priority - a.priority)
                .map((p) => {
                  const m = matchesFor(p, rows, topoByVhost.get(p.vhost));
                  const wins = m?.filter((x) => x.wins).length;
                  return (
                    <tr
                      key={`${p.vhost}/${p.name}`}
                      className="clickable"
                      onClick={() => setEditing(p)}
                    >
                      <td>
                        <div className="cell-name">{p.name}</div>
                        <div className="cell-sub">vhost {p.vhost}</div>
                      </td>
                      <td className="mono">{p.pattern}</td>
                      <td className="mono muted">{p['apply-to']}</td>
                      <td className="r num">{p.priority}</td>
                      <td style={{ whiteSpace: 'normal' }}>
                        <div className="chips">{defSummary(p.definition)}</div>
                      </td>
                      <td className="r num">
                        {m === undefined ? '…' : wins}
                        {m && m.length > (wins ?? 0) && (
                          <div className="cell-sub" style={{ color: 'var(--warn)' }}>
                            {m.length - wins!} overridden
                          </div>
                        )}
                      </td>
                      <td className="r" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="btn btn--ghost btn--icon btn--sm btn--danger"
                          aria-label={`Delete ${p.name}`}
                          disabled={!access.writable}
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              {list.isSuccess && rows.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty" style={{ padding: 'var(--space-5) 0' }}>
                      <span className="label">
                        no {kind === 'operator' ? 'operator policies' : 'policies'}
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {editing && (
        <PolicyEditor
          key={editing === 'new' ? 'new' : `${editing.vhost}/${editing.name}`}
          connId={connId}
          operator={kind === 'operator'}
          existing={editing === 'new' ? undefined : editing}
          defaultVhost={vhost ?? '/'}
          all={rows}
          readOnly={!access.writable}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          options={{
            title: `Delete policy "${deleting.name}"?`,
            body: (
              <span>Objects it applied to fall back to the next matching policy, or to none.</span>
            ),
            confirmLabel: 'Delete policy',
            typeToConfirm: requiresTypedConfirmation(access.environment)
              ? deleting.name
              : undefined,
            danger: true,
          }}
          busy={remove.isPending}
          error={remove.isError ? problemOf(remove.error).message : undefined}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting)}
        />
      )}
    </div>
  );
}

function PolicyEditor({
  connId,
  operator,
  existing,
  defaultVhost,
  all,
  readOnly,
  onClose,
}: {
  connId: string;
  operator: boolean;
  existing: Policy | undefined;
  defaultVhost: string;
  all: Policy[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(existing?.name ?? '');
  const [vhost, setVhost] = useState(existing?.vhost ?? defaultVhost);
  const [pattern, setPattern] = useState(existing?.pattern ?? '^');
  const [applyTo, setApplyTo] = useState<string>(existing?.['apply-to'] ?? 'queues');
  const [priority, setPriority] = useState(String(existing?.priority ?? 0));
  const [rows, setRows] = useState<Array<[string, string]>>(
    existing
      ? Object.entries(existing.definition).map(([k, v]) => [
          k,
          typeof v === 'object' ? JSON.stringify(v) : String(v),
        ])
      : [['', '']],
  );
  const vhosts = useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => api.vhosts(connId),
    staleTime: 30_000,
  });
  const topo = useQuery({
    queryKey: ['topology-once', connId, vhost],
    queryFn: () => api.topology(connId, vhost),
    staleTime: 15_000,
  });

  const keys = POLICY_KEYS.filter(
    (k) =>
      (!operator || k.operator) &&
      (k.appliesTo === 'all' ||
        applyTo === 'all' ||
        (k.appliesTo === 'exchanges') === (applyTo === 'exchanges')),
  );
  const definition = useMemo(() => {
    const d: Record<string, unknown> = {};
    for (const [k, v] of rows) {
      if (!k) continue;
      const spec = POLICY_KEYS.find((x) => x.key === k);
      d[k] = spec ? coerceArg(spec, v) : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
    }
    return d;
  }, [rows]);
  let regexError: string | undefined;
  try {
    new RegExp(pattern);
  } catch (e) {
    regexError = (e as Error).message;
  }
  const draft: Policy = {
    name: name || '(new)',
    vhost,
    pattern,
    'apply-to': applyTo,
    priority: Number(priority) || 0,
    definition,
  };
  const others = all.filter(
    (p) => !(existing && p.vhost === existing.vhost && p.name === existing.name),
  );
  const preview = regexError ? [] : (matchesFor(draft, [...others, draft], topo.data) ?? []);

  const save = useMutation({
    mutationFn: () =>
      api.setPolicy(
        connId,
        vhost,
        name,
        { pattern, 'apply-to': applyTo, priority: Number(priority) || 0, definition },
        operator,
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['policies', connId] });
      onClose();
    },
  });

  return (
    <Drawer
      eyebrow={existing ? 'EDIT' : 'NEW'}
      title={existing ? existing.name : operator ? 'New operator policy' : 'New policy'}
      onClose={onClose}
      footer={
        <>
          {save.isError && (
            <span className="field__error" style={{ flex: 1 }}>
              {problemOf(save.error).message}
            </span>
          )}
          <span style={{ flex: save.isError ? 0 : 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            disabled={readOnly || !name || !!regexError || save.isPending}
            onClick={() => save.mutate()}
          >
            {existing ? 'Save policy' : 'Create policy'}
          </button>
        </>
      }
    >
      <fieldset className="plain-fieldset" disabled={readOnly}>
        <div className="form-section">
          <div className="form-grid">
            <label className="field">
              <span className="label">Name</span>
              <input
                className="input input--mono"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!!existing}
                autoFocus={!existing}
              />
            </label>
            <label className="field">
              <span className="label">Vhost</span>
              <select
                className="input input--mono"
                value={vhost}
                onChange={(e) => setVhost(e.target.value)}
                disabled={!!existing}
              >
                {(vhosts.data ?? [{ name: vhost }]).map((v) => (
                  <option key={v.name}>{v.name}</option>
                ))}
              </select>
            </label>
            <label className="field span-2">
              <span className="label">Pattern (regular expression on the name)</span>
              <input
                className="input input--mono"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                aria-invalid={!!regexError}
              />
              {regexError && <span className="field__error">{regexError}</span>}
              {!regexError && !pattern.startsWith('^') && (
                <span className="field__hint">
                  Without ^ the pattern matches anywhere in the name.
                </span>
              )}
            </label>
            <div className="field span-2">
              <span className="label">Applies to</span>
              <div className="segmented" role="group">
                {APPLY_TO.map((a) => (
                  <button
                    type="button"
                    key={a}
                    aria-pressed={applyTo === a}
                    onClick={() => setApplyTo(a)}
                  >
                    {a.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span className="label">Priority</span>
              <input
                className="input input--mono"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                inputMode="numeric"
              />
            </label>
          </div>
        </div>
        <div className="form-section">
          <span className="label">Definition</span>
          <div className="raw-args">
            {rows.map(([k, v], i) => {
              const spec = POLICY_KEYS.find((x) => x.key === k);
              return (
                <div key={i} className="raw-args__row">
                  <select
                    className="input input--mono"
                    value={k}
                    onChange={(e) =>
                      setRows(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))
                    }
                  >
                    <option value="">key…</option>
                    {keys.map((x) => (
                      <option key={x.key} value={x.key} title={x.help}>
                        {x.key}
                      </option>
                    ))}
                    {k && !keys.some((x) => x.key === k) && <option value={k}>{k}</option>}
                  </select>
                  {spec?.type === 'enum' ? (
                    <select
                      className="input"
                      value={v}
                      onChange={(e) =>
                        setRows(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))
                      }
                    >
                      <option value="" />
                      {spec.options!.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="input input--mono"
                      value={v}
                      placeholder={spec?.help}
                      onChange={(e) =>
                        setRows(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))
                      }
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn--ghost btn--icon btn--sm"
                    aria-label="Remove key"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setRows([...rows, ['', '']])}
            >
              <Plus size={12} /> key
            </button>
          </div>
        </div>
      </fieldset>
      <div className="form-section">
        <span className="label">
          Live preview · {preview.filter((p) => p.wins).length} applied,{' '}
          {preview.filter((p) => !p.wins).length} overridden
        </span>
        <div className="sim-steps">
          {preview.slice(0, 50).map((p) => (
            <div key={p.id}>
              <Led tone={p.wins ? 'ok' : 'warn'} />
              <span className="mono small">
                {p.name} <span className="faint">{p.kind}</span>
                {!p.wins && (
                  <span style={{ color: 'var(--warn)' }}>
                    {' '}
                    · overridden by "{p.winner}" (higher priority)
                  </span>
                )}
              </span>
            </div>
          ))}
          {preview.length === 0 && (
            <span className="faint small">
              {topo.isLoading ? 'Loading objects…' : 'Matches nothing in this vhost yet.'}
            </span>
          )}
          {preview.length > 50 && (
            <span className="faint small">…and {preview.length - 50} more</span>
          )}
        </div>
      </div>
    </Drawer>
  );
}
