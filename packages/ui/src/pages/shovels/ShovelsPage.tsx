import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'wouter';
import { ArrowRight, Copy, Download, Plus, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import {
  explainShovelReason,
  type ShovelRow,
  type ShovelState,
  type ShovelValue,
} from '@rabbit-ui/core';
import { usePoll } from '../../app/settings';
import { useCurrent } from '../../app/Shell';
import { api, problemOf } from '../../lib/api';
import { fmtInt } from '../../lib/format';
import { Led, Notice, ProblemNotice, Tag } from '../../components/primitives';
import { summarize, type EndpointSummary } from './describe';
import { ShovelEditor, STATE_TONE } from './ShovelEditor';

type StateFilter = 'all' | 'running' | 'problem';
type EditorState =
  { mode: 'edit'; row: ShovelRow } | { mode: 'new' } | { mode: 'clone'; row: ShovelRow } | null;

const keyOf = (r: Pick<ShovelRow, 'vhost' | 'name'>) => `${r.vhost}/${r.name}`;

export function ShovelsPage({ connId }: { connId: string }) {
  const poll = usePoll();
  const { vhost } = useCurrent();
  const [search, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['shovels', connId],
    queryFn: () => api.shovels(connId),
    refetchInterval: poll,
    retry: false,
  });
  const connections = useQuery({ queryKey: ['connections'], queryFn: api.connections });
  const caps = useQuery({
    queryKey: ['capabilities', connId],
    queryFn: () => api.capabilities(connId),
    retry: false,
  });
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity });

  const connection = connections.data?.find((c) => c.id === connId);
  const readOnly = !!meta.data?.readOnly || !!connection?.readOnly;
  const canManage = caps.data?.features['shovels.manage'].status !== 'unavailable';

  const [text, setText] = useState('');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editorState, setEditor] = useState<EditorState>(null);
  const [importResult, setImportResult] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Deep link from the topology graph: ?shovel=vhost/name
  const deepLink = search.get('shovel');
  const linkedRow = deepLink ? list.data?.rows.find((r) => keyOf(r) === deepLink) : undefined;
  const editor: EditorState = editorState ?? (linkedRow ? { mode: 'edit', row: linkedRow } : null);
  const closeEditor = () => {
    setEditor(null);
    if (deepLink)
      setSearchParams((p) => {
        p.delete('shovel');
        return p;
      });
  };

  const rows = useMemo(() => {
    const all = list.data?.rows ?? [];
    const q = text.trim().toLowerCase();
    return all.filter((r) => {
      if (vhost && r.vhost !== vhost) return false;
      if (stateFilter === 'running' && r.state !== 'running') return false;
      if (stateFilter === 'problem' && r.state === 'running') return false;
      if (!q) return true;
      return [r.name, r.vhost, JSON.stringify(r.definition ?? r.status ?? {})].some((s) =>
        s.toLowerCase().includes(q),
      );
    });
  }, [list.data, text, stateFilter, vhost]);

  const counts = useMemo(() => {
    const c: Record<ShovelState, number> = {
      running: 0,
      starting: 0,
      pending: 0,
      terminated: 0,
      unknown: 0,
    };
    for (const r of list.data?.rows ?? []) c[r.state]++;
    return c;
  }, [list.data]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['shovels', connId] });
  const bulk = useMutation({
    mutationFn: async (action: 'restart' | 'delete') => {
      const targets = rows.filter((r) => selected.has(keyOf(r)) && r.type === 'dynamic');
      for (const r of targets) {
        if (action === 'restart') await api.restartShovel(connId, r.vhost, r.name);
        else await api.deleteShovel(connId, r.vhost, r.name);
      }
    },
    onSuccess: async () => {
      setSelected(new Set());
      await invalidate();
    },
  });
  const restartOne = useMutation({
    mutationFn: (r: ShovelRow) => api.restartShovel(connId, r.vhost, r.name),
    onSuccess: invalidate,
  });

  const exportSelected = () => {
    const source = selected.size ? rows.filter((r) => selected.has(keyOf(r))) : rows;
    const data = source
      .filter((r) => r.definition)
      .map((r) => ({ vhost: r.vhost, name: r.name, value: r.definition }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `shovels-${connId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importFile = async (file: File) => {
    const results: string[] = [];
    try {
      const data = JSON.parse(await file.text()) as Array<{
        vhost: string;
        name: string;
        value: ShovelValue;
      }>;
      if (!Array.isArray(data)) throw new Error('Expected an array of { vhost, name, value }');
      for (const s of data) {
        try {
          await api.saveShovel(connId, s.vhost, s.name, s.value);
          results.push(`✓ ${s.vhost}/${s.name}`);
        } catch (e) {
          const p = problemOf(e);
          const details = Array.isArray(p.details)
            ? (p.details as Array<{ message?: string }>).map((d) => d.message).join('; ')
            : '';
          results.push(`✗ ${s.vhost}/${s.name}: ${details || p.message}`);
        }
      }
    } catch (e) {
      results.push(`✗ ${(e as Error).message}`);
    }
    setImportResult(results);
    await invalidate();
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(keyOf(r)));
  const toggle = (k: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="page-header__crumbs">
            <b>{connId}</b> / {vhost ?? 'all vhosts'} / shovels
          </div>
          <h1 className="page-header__title">
            Shovels
            <small>
              {counts.running} running · {counts.terminated} terminated
              {counts.starting + counts.pending
                ? ` · ${counts.starting + counts.pending} starting`
                : ''}
            </small>
          </h1>
        </div>
        <div className="page-header__actions">
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])}
          />
          <button
            className="btn btn--sm"
            onClick={() => fileRef.current?.click()}
            disabled={readOnly || !canManage}
          >
            <Upload size={12} /> Import
          </button>
          <button
            className="btn btn--sm"
            onClick={exportSelected}
            disabled={!list.data?.definitionsAvailable}
          >
            <Download size={12} /> Export{selected.size ? ` (${selected.size})` : ''}
          </button>
          <button
            className="btn btn--primary"
            onClick={() => setEditor({ mode: 'new' })}
            disabled={readOnly || !canManage}
          >
            <Plus size={14} /> New shovel
          </button>
        </div>
      </header>

      {caps.data && !canManage && (
        <Notice tone="warn" title="Shovels cannot be created with this connection">
          <span className="muted">{caps.data.features['shovels.manage'].note}</span>
        </Notice>
      )}
      {list.data?.notes.map((n) => (
        <Notice key={n} tone="info" title={n} />
      ))}
      {list.isError && (
        <ProblemNotice title="Cannot load shovels" problem={problemOf(list.error)} />
      )}
      {importResult && (
        <Notice
          tone={importResult.some((r) => r.startsWith('✗')) ? 'warn' : 'ok'}
          title={`Import finished – ${importResult.length} item(s)`}
        >
          {importResult.map((r) => (
            <code key={r}>{r}</code>
          ))}
          <span className="muted">
            Exports contain *** instead of passwords; they are restored from saved connections with
            the same host and user.
          </span>
        </Notice>
      )}

      <div className="panel">
        <div className="table-toolbar">
          <div className="topo__search" style={{ flex: '0 1 320px' }}>
            <Search size={13} />
            <input
              className="input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Filter by name, queue, host…"
              aria-label="Filter shovels"
            />
          </div>
          <div className="segmented" role="group" aria-label="State filter">
            {(['all', 'running', 'problem'] as const).map((f) => (
              <button key={f} aria-pressed={stateFilter === f} onClick={() => setStateFilter(f)}>
                {f === 'problem'
                  ? `not running ${counts.terminated + counts.starting + counts.pending || ''}`
                  : f}
              </button>
            ))}
          </div>
          <span style={{ flex: 1 }} />
          {selected.size > 0 && (
            <>
              <span className="label">{selected.size} selected</span>
              <button
                className="btn btn--sm"
                disabled={readOnly || bulk.isPending}
                onClick={() => bulk.mutate('restart')}
              >
                <RotateCcw size={12} /> Restart
              </button>
              <button
                className="btn btn--sm btn--danger"
                disabled={readOnly || bulk.isPending}
                onClick={() =>
                  confirm(`Delete ${selected.size} shovel(s)?`) && bulk.mutate('delete')
                }
              >
                <Trash2 size={12} /> Delete
              </button>
            </>
          )}
        </div>

        <div className="table-wrap">
          <table className="table shovel-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelected(allSelected ? new Set() : new Set(rows.map(keyOf)))
                      }
                      aria-label="Select all"
                    />
                  </label>
                </th>
                <th>State</th>
                <th>Name</th>
                <th>Source</th>
                <th />
                <th>Destination</th>
                <th className="r">Forwarded</th>
                <th className="r" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const sum = summarize(r, connections.data ?? []);
                const explanation =
                  r.state === 'terminated' ? explainShovelReason(r.status?.reason) : undefined;
                return (
                  <tr
                    key={keyOf(r)}
                    className="clickable"
                    onClick={() => setEditor({ mode: 'edit', row: r })}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={selected.has(keyOf(r))}
                          onChange={() => toggle(keyOf(r))}
                          aria-label={`Select ${r.name}`}
                        />
                      </label>
                    </td>
                    <td>
                      <span className="cell-name" style={{ fontFamily: 'var(--font-mono)' }}>
                        <Led
                          tone={STATE_TONE[r.state]}
                          pulse={r.state === 'starting' || r.state === 'pending'}
                        />
                        {r.state}
                      </span>
                      {explanation && <div className="cell-sub err">{explanation.title}</div>}
                    </td>
                    <td>
                      <div className="cell-name">
                        {r.name}
                        {r.type === 'static' && <Tag>static</Tag>}
                      </div>
                      <div className="cell-sub">vhost {r.vhost}</div>
                    </td>
                    <td>{sum ? <Endpoint e={sum.src} /> : <span className="faint">—</span>}</td>
                    <td className="faint">
                      <ArrowRight size={14} />
                    </td>
                    <td>{sum ? <Endpoint e={sum.dest} /> : <span className="faint">—</span>}</td>
                    <td className="r num">
                      {r.status?.forwarded !== undefined ? fmtInt(r.status.forwarded) : '—'}
                    </td>
                    <td className="r" onClick={(e) => e.stopPropagation()}>
                      {r.type === 'dynamic' && (
                        <>
                          <button
                            className="btn btn--ghost btn--icon btn--sm"
                            title="Restart"
                            aria-label={`Restart ${r.name}`}
                            disabled={readOnly}
                            onClick={() => restartOne.mutate(r)}
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            className="btn btn--ghost btn--icon btn--sm"
                            title="Clone"
                            aria-label={`Clone ${r.name}`}
                            disabled={readOnly || !r.definition}
                            onClick={() => setEditor({ mode: 'clone', row: r })}
                          >
                            <Copy size={13} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {list.isSuccess && rows.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <div className="empty" style={{ padding: 'var(--space-5) 0' }}>
                      <span className="label">
                        {list.data.rows.length ? 'nothing matches' : 'no shovels yet'}
                      </span>
                      {!list.data.rows.length && (
                        <p className="muted">
                          A shovel moves messages from a queue or exchange to another one – on this
                          broker or another.
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editor && (
        <ShovelEditor
          key={editor.mode === 'new' ? 'new' : `${editor.mode}:${keyOf(editor.row)}`}
          connId={connId}
          connection={connection}
          connections={connections.data ?? []}
          row={
            editor.mode === 'edit'
              ? (list.data?.rows.find((r) => keyOf(r) === keyOf(editor.row)) ?? editor.row)
              : undefined
          }
          cloneOf={editor.mode === 'clone' ? editor.row : undefined}
          defaultVhost={vhost ?? '/'}
          readOnly={readOnly || !canManage}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}

function Endpoint({ e }: { e: EndpointSummary }) {
  return (
    <div className="endpoint">
      <div className="endpoint__object">
        <span className="label">{e.object}</span>{' '}
        {e.name || <span className="faint">(server-named)</span>}
      </div>
      <div className="cell-sub">
        {e.broker} · vhost {e.vhost}
      </div>
    </div>
  );
}
