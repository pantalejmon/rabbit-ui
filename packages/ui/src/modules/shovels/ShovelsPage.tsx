import { problemOf, problemText } from '@platform/api/http.util';
import { useManagedObjects } from '@platform/connections/useManagedObjects';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { downloadJson } from '@platform/files/download.util';
import { useCurrent } from '@platform/shell/useCurrent';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { managedKey } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'wouter';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { useConnections } from '@platform/connections/useConnections';
import { usePoll } from '@platform/shell/usePoll';
import { ShovelEditor } from './editor/ShovelEditor';
import { ImportSummary } from './list/ImportSummary';
import { countStates, filterRows } from './list/shovel-filter.logic';
import { exportShovels, importShovels } from './list/shovel-transfer.logic';
import { shovelKey, ShovelsTable } from './list/ShovelsTable';
import { shovelsApi } from './shovels.api';
import './shovels.css';
import type { StateFilter } from './list/shovel-filter.dto';
import type { ImportOutcome } from './list/shovel-transfer.dto';
import type { JSX } from 'react';

type EditorState =
  { mode: 'edit'; row: ShovelRow } | { mode: 'new' } | { mode: 'clone'; row: ShovelRow } | null;

export function ShovelsPage({ connId }: { connId: string }): JSX.Element {
  const poll = usePoll();
  const { vhost } = useCurrent();
  const [search, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['shovels', connId],
    queryFn: () => shovelsApi.list(connId),
    refetchInterval: poll,
    retry: false,
  });
  const connections = useConnections();
  const caps = useCapabilities(connId);
  const access = useWriteAccess(connId, 'shovel.save');
  const connection = connections.data?.find((connection) => connection.id === connId);
  const canManage = caps.data?.features['shovels.manage'].status !== 'unavailable';
  const readOnly = !access.writable;

  const [text, setText] = useState('');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editorState, setEditor] = useState<EditorState>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [imported, setImported] = useState<ImportOutcome[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // deep link from the topology graph: ?shovel=vhost/name
  const deepLink = search.get('shovel');
  const linkedRow = deepLink
    ? list.data?.rows.find((row) => shovelKey(row) === deepLink)
    : undefined;
  const editor: EditorState = editorState ?? (linkedRow ? { mode: 'edit', row: linkedRow } : null);
  const closeEditor = () => {
    setEditor(null);
    if (deepLink) {
      setSearchParams((params) => {
        params.delete('shovel');
        return params;
      });
    }
  };

  const rows = useMemo(
    () => filterRows(list.data?.rows ?? [], text, stateFilter, vhost),
    [list.data, text, stateFilter, vhost],
  );
  const counts = useMemo(() => countStates(list.data?.rows ?? []), [list.data]);
  const notRunning = counts.terminated + counts.starting + counts.pending;
  const selectedRows = rows.filter((row) => selected.has(shovelKey(row)));
  const selectedDynamic = selectedRows.filter((selectedRow) => selectedRow.type === 'dynamic');
  const managed = useManagedObjects(connId);
  const managedOf = (row: ShovelRow) => managed.get(managedKey('shovel', row.vhost, row.name));

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['shovels', connId] });
  const bulk = useMutation({
    mutationFn: async (action: 'restart' | 'delete') => {
      for (const shovelRow of selectedDynamic) {
        await (action === 'restart'
          ? shovelsApi.restart(connId, shovelRow.vhost, shovelRow.name)
          : shovelsApi.remove(connId, shovelRow.vhost, shovelRow.name));
      }
    },
    onSuccess: async () => {
      setSelected(new Set());
      setConfirmingDelete(false);
      await invalidate();
    },
  });
  const restartOne = useMutation({
    mutationFn: (shovelRow: ShovelRow) =>
      shovelsApi.restart(connId, shovelRow.vhost, shovelRow.name),
    onSuccess: invalidate,
  });

  const exportFile = () => {
    const date = new Date().toISOString().slice(0, 10);
    downloadJson(
      `shovels-${connId}-${date}.json`,
      exportShovels(selected.size ? selectedRows : rows),
    );
  };
  const importFile = async (file: File) => {
    setImported(
      await importShovels(await file.text(), (vhost, name, value) =>
        shovelsApi.save(connId, vhost, name, value),
      ),
    );
    await invalidate();
  };

  return (
    <div className="page">
      <PageHeader
        title="Shovels"
        description={`${counts.running} running${notRunning ? `, ${notRunning} not running` : ''}. A shovel moves messages from a queue or exchange to another one, on this broker or another.`}
        actions={
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => {
                const picked = event.target.files?.[0];
                if (picked) {
                  void importFile(picked);
                }
                event.target.value = '';
              }}
            />
            <button
              className="btn"
              onClick={() => fileInput.current?.click()}
              disabled={readOnly || !canManage}
              title={access.reason}
            >
              <Upload /> Import
            </button>
            <button
              className="btn"
              onClick={exportFile}
              disabled={!list.data?.definitionsAvailable}
            >
              <Download /> {selected.size ? `Export ${selected.size}` : 'Export'}
            </button>
            <button
              className="btn btn--primary"
              onClick={() => setEditor({ mode: 'new' })}
              disabled={readOnly || !canManage}
              title={access.reason}
            >
              <Plus /> New shovel
            </button>
          </>
        }
      />

      {caps.data && !canManage && (
        <Notice tone="warn" title="Shovels cannot be managed with this connection">
          {caps.data.features['shovels.manage'].note}
        </Notice>
      )}
      {list.data?.notes.map((note) => (
        <Notice key={note} tone="warn" title={note} />
      ))}
      {list.isError && (
        <ProblemNotice title="Cannot load shovels" problem={problemOf(list.error)} />
      )}
      {imported && <ImportSummary outcomes={imported} onDismiss={() => setImported(null)} />}

      <div className="panel">
        <div className="table-toolbar">
          <div className="input-with-icon table-toolbar__search">
            <Search />
            <input
              className="input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Filter by name, queue or host"
              aria-label="Filter shovels"
            />
          </div>
          <div className="segmented" role="group" aria-label="State">
            <button aria-pressed={stateFilter === 'all'} onClick={() => setStateFilter('all')}>
              All
            </button>
            <button
              aria-pressed={stateFilter === 'running'}
              onClick={() => setStateFilter('running')}
            >
              Running
            </button>
            <button
              aria-pressed={stateFilter === 'problem'}
              onClick={() => setStateFilter('problem')}
            >
              Not running{notRunning ? ` (${notRunning})` : ''}
            </button>
          </div>
          <span style={{ flex: 1 }} />
          {selectedDynamic.length > 0 && (
            <>
              <span className="text-2">{selectedDynamic.length} selected</span>
              <button
                className="btn btn--sm"
                disabled={readOnly || bulk.isPending}
                onClick={() => bulk.mutate('restart')}
              >
                <RotateCcw /> Restart
              </button>
              <button
                className="btn btn--sm btn--danger-outline"
                disabled={readOnly || bulk.isPending}
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 /> Delete
              </button>
            </>
          )}
        </div>
        {list.isSuccess && rows.length === 0 ? (
          <p className="panel__empty">
            {list.data.rows.length ? 'No shovel matches the filter.' : 'No shovels yet.'}
          </p>
        ) : (
          <ShovelsTable
            rows={rows}
            connections={connections.data ?? []}
            selected={selected}
            onSelectedChange={setSelected}
            readOnly={readOnly}
            onOpen={(row) => setEditor({ mode: 'edit', row })}
            onRestart={(row) => restartOne.mutate(row)}
            onClone={(row) => setEditor({ mode: 'clone', row })}
            managedOf={managedOf}
          />
        )}
      </div>

      {editor && (
        <ShovelEditor
          key={editor.mode === 'new' ? 'new' : `${editor.mode}:${shovelKey(editor.row)}`}
          connId={connId}
          connection={connection}
          connections={connections.data ?? []}
          row={
            editor.mode === 'edit'
              ? (list.data?.rows.find((row) => shovelKey(row) === shovelKey(editor.row)) ??
                editor.row)
              : undefined
          }
          cloneOf={editor.mode === 'clone' ? editor.row : undefined}
          defaultVhost={vhost ?? '/'}
          readOnly={readOnly || !canManage}
          managedBy={editor.mode === 'edit' ? managedOf(editor.row) : undefined}
          onClose={closeEditor}
        />
      )}
      {confirmingDelete && (
        <ConfirmDialog
          options={{
            title: `Delete ${selectedDynamic.length} ${selectedDynamic.length === 1 ? 'shovel' : 'shovels'}?`,
            body: <p>Messages they already moved stay where they are.</p>,
            confirmLabel: 'Delete',
            managedBy: selectedDynamic
              .map(managedOf)
              .find((managedObject) => managedObject !== undefined),
            typeToConfirm: requiresTypedConfirmation(access.environment) ? connId : undefined,
            danger: true,
          }}
          busy={bulk.isPending}
          error={bulk.isError ? problemText(bulk.error) : undefined}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => bulk.mutate('delete')}
        />
      )}
    </div>
  );
}
