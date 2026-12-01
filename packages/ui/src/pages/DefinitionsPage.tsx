import { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import type { Definitions, DiffItem, DiffStatus } from '@rabbit-ui/core';
import { useCurrent } from '../app/Shell';
import { api, problemOf } from '../lib/api';
import { useWriteAccess } from '../lib/access';
import { ConfirmDialog } from '../components/Confirm';
import { Led, Notice, Panel, ProblemNotice, Tag } from '../components/primitives';

const STATUS_TONE: Record<DiffStatus, 'ok' | 'warn' | 'err' | 'off'> = {
  create: 'ok',
  update: 'warn',
  conflict: 'err',
  same: 'off',
};

export function DefinitionsPage({ connId }: { connId: string }) {
  const { vhost } = useCurrent();
  const access = useWriteAccess(connId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; defs: Definitions } | null>(null);
  const [items, setItems] = useState<DiffItem[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const exportDefs = useMutation({
    mutationFn: () => api.definitions(connId, vhost),
    onSuccess: (defs) => {
      const blob = new Blob([JSON.stringify(defs, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `definitions-${connId}-${vhost ?? 'cluster'}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    },
  });

  const preview = useMutation({
    mutationFn: (defs: Definitions) => api.previewDefinitions(connId, defs, vhost),
    onSuccess: (r) => {
      setItems(r.items);
      setSelected(
        new Set(
          r.items
            .filter((i) => i.status === 'create' || i.status === 'update')
            .map((i) => `${i.kind}:${i.key}`),
        ),
      );
    },
  });

  const importDefs = useMutation({
    mutationFn: () => api.importDefinitions(connId, file!.defs, [...selected], vhost),
    onSuccess: (r) => {
      setConfirming(false);
      setDone(`Imported ${r.imported} item(s).`);
      preview.mutate(file!.defs);
    },
  });

  const onFile = async (f: File) => {
    setDone(null);
    try {
      const defs = JSON.parse(await f.text()) as Definitions;
      setFile({ name: f.name, defs });
      preview.mutate(defs);
    } catch (e) {
      setFile(null);
      setItems(null);
      setDone(`✗ ${f.name}: ${(e as Error).message}`);
    }
  };

  const counts = useMemo(() => {
    const c: Record<DiffStatus, number> = { create: 0, update: 0, conflict: 0, same: 0 };
    for (const i of items ?? []) c[i.status]++;
    return c;
  }, [items]);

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
            <b>{connId}</b> / {vhost ?? 'cluster'} / definitions
          </div>
          <h1 className="page-header__title">
            Definitions <small>{vhost ? `vhost ${vhost}` : 'whole cluster'}</small>
          </h1>
        </div>
        <div className="page-header__actions">
          <button
            className="btn btn--sm"
            onClick={() => exportDefs.mutate()}
            disabled={exportDefs.isPending}
          >
            <Download size={12} /> Export {vhost ? 'vhost' : 'cluster'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])}
          />
          <button
            className="btn btn--primary"
            onClick={() => fileRef.current?.click()}
            disabled={!access.writable}
            title={access.reason}
          >
            <Upload size={14} /> Import…
          </button>
        </div>
      </header>

      <Notice tone="info" title="Definitions describe topology, not data">
        <span className="muted">
          They contain vhosts, exchanges, queues, bindings, policies and parameters (shovels,
          federation) – and for the whole cluster also users and permissions. Messages are not
          included.{' '}
          {vhost
            ? 'Select "all vhosts" in the top bar for a cluster-wide export.'
            : 'Select a vhost in the top bar to export only that vhost.'}
        </span>
      </Notice>
      {exportDefs.isError && (
        <ProblemNotice title="Export failed" problem={problemOf(exportDefs.error)} />
      )}
      {preview.isError && (
        <ProblemNotice title="Cannot compare with the broker" problem={problemOf(preview.error)} />
      )}
      {done && <Notice tone={done.startsWith('✗') ? 'err' : 'ok'} title={done} />}

      {items && file && (
        <Panel
          index="01"
          title={`Import preview · ${file.name}`}
          meta={
            <span className="chips">
              <Tag tone="ok">{counts.create} new</Tag>
              <Tag tone="warn">{counts.update} update</Tag>
              <Tag tone="err">{counts.conflict} conflict</Tag>
              <Tag>{counts.same} unchanged</Tag>
            </span>
          }
          flush
        >
          <div className="table-wrap" style={{ maxHeight: '55vh' }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th>Status</th>
                  <th>Kind</th>
                  <th>Object</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const k = `${i.kind}:${i.key}`;
                  return (
                    <tr key={k}>
                      <td>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={selected.has(k)}
                            disabled={i.status === 'same'}
                            onChange={() => toggle(k)}
                            aria-label={`Import ${i.label}`}
                          />
                        </label>
                      </td>
                      <td>
                        <span className="cell-name" style={{ fontFamily: 'var(--font-mono)' }}>
                          <Led tone={STATUS_TONE[i.status]} /> {i.status}
                        </span>
                      </td>
                      <td className="mono muted">{i.kind}</td>
                      <td className="mono">{i.label}</td>
                      <td
                        className="faint"
                        style={{ whiteSpace: 'normal', fontSize: 'var(--fs-xs)' }}
                      >
                        {i.detail}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div
            className="table-toolbar"
            style={{ borderTop: '1px solid var(--line)', borderBottom: 0 }}
          >
            <span className="label">{selected.size} selected</span>
            <span style={{ flex: 1 }} />
            <button
              className="btn btn--primary"
              disabled={selected.size === 0 || !access.writable}
              onClick={() => setConfirming(true)}
            >
              Import selected
            </button>
          </div>
        </Panel>
      )}

      {confirming && (
        <ConfirmDialog
          options={{
            title: `Import ${selected.size} item(s)?`,
            body: (
              <span>
                Into {vhost ? `vhost "${vhost}"` : 'the whole cluster'} on <b>{connId}</b>. Existing
                policies and parameters are overwritten.
              </span>
            ),
            confirmLabel: 'Import',
            typeToConfirm: access.environment === 'prod' ? connId : undefined,
          }}
          busy={importDefs.isPending}
          error={importDefs.isError ? problemOf(importDefs.error).message : undefined}
          onCancel={() => setConfirming(false)}
          onConfirm={() => importDefs.mutate()}
        />
      )}
    </div>
  );
}
