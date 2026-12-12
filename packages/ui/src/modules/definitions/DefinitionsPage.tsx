import { problemOf, problemText } from '@platform/api/http.util';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { downloadJson } from '@platform/files/download.util';
import { useCurrent } from '@platform/shell/useCurrent';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { DiffItem } from '@rabbit-ui/core/definitions/diff.dto';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useAccess } from '@platform/connections/useAccess';
import { definitionsApi } from './definitions.api';
import { ImportPreview, itemKey } from './ImportPreview';
import type { JSX } from 'react';

interface UploadedFile {
  name: string;
  definitions: Definitions;
}

type Outcome = { tone: 'ok' | 'err'; message: string };

export function DefinitionsPage({ connId }: { connId: string }): JSX.Element {
  const { vhost } = useCurrent();
  const access = useWriteAccess(connId, 'definitions.import');
  const exportAccess = useAccess(connId).read('definitions.export');
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [items, setItems] = useState<DiffItem[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const exportDefinitions = useMutation({
    mutationFn: () => definitionsApi.export(connId, vhost),
    onSuccess: (definitions) => {
      const date = new Date().toISOString().slice(0, 10);
      downloadJson(`definitions-${connId}-${vhost ?? 'cluster'}-${date}.json`, definitions);
    },
  });

  const preview = useMutation({
    mutationFn: (definitions: Definitions) => definitionsApi.preview(connId, definitions, vhost),
    onSuccess: (result) => {
      setItems(result.items);
      setSelected(
        new Set(
          result.items
            .filter((item) => item.status === 'create' || item.status === 'update')
            .map(itemKey),
        ),
      );
    },
  });

  const importDefinitions = useMutation({
    mutationFn: (uploaded: UploadedFile) =>
      definitionsApi.import(connId, uploaded.definitions, [...selected], vhost),
    onSuccess: (result, uploaded) => {
      setConfirming(false);
      setOutcome({
        tone: 'ok',
        message: `Imported ${result.imported} ${result.imported === 1 ? 'item' : 'items'}.`,
      });
      preview.mutate(uploaded.definitions);
    },
  });

  const openFile = async (picked: File) => {
    setOutcome(null);
    try {
      const definitions = JSON.parse(await picked.text()) as Definitions;
      setFile({ name: picked.name, definitions });
      preview.mutate(definitions);
    } catch (error) {
      setFile(null);
      setItems(null);
      setOutcome({
        tone: 'err',
        message: `${picked.name} is not valid JSON: ${(error as Error).message}`,
      });
    }
  };

  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });

  const scope = vhost ? `virtual host ${vhost}` : 'the whole cluster';

  return (
    <div className="page">
      <PageHeader
        title="Definitions"
        description={`Exchanges, queues, bindings, policies and parameters of ${scope}. Messages are not included.`}
        actions={
          <>
            <button
              className="btn"
              onClick={() => exportDefinitions.mutate()}
              disabled={!exportAccess.writable || exportDefinitions.isPending}
              title={exportAccess.reason}
            >
              <Download /> Export
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => {
                const picked = event.target.files?.[0];
                if (picked) {
                  void openFile(picked);
                }
                event.target.value = '';
              }}
            />
            <button
              className="btn btn--primary"
              onClick={() => fileInput.current?.click()}
              disabled={!access.writable}
              title={access.reason}
            >
              <Upload /> Import
            </button>
          </>
        }
      />

      {exportDefinitions.isError && (
        <ProblemNotice title="Export failed" problem={problemOf(exportDefinitions.error)} />
      )}
      {preview.isError && (
        <ProblemNotice
          title="Cannot compare the file with the broker"
          problem={problemOf(preview.error)}
        />
      )}
      {outcome && <Notice tone={outcome.tone} title={outcome.message} />}

      {items && file ? (
        <ImportPreview
          fileName={file.name}
          items={items}
          selected={selected}
          onToggle={toggle}
          onImport={() => setConfirming(true)}
          canImport={access.writable}
        />
      ) : (
        <div className="panel">
          <div className="empty">
            <h2>Compare before you import</h2>
            <p>
              Choose a definitions file to see what is new, what changes and what conflicts with{' '}
              {scope}. Nothing is written until you confirm.
            </p>
          </div>
        </div>
      )}

      {confirming && file && (
        <ConfirmDialog
          options={{
            title: `Import ${selected.size} ${selected.size === 1 ? 'item' : 'items'}?`,
            body: (
              <p>
                Into {scope}. Existing policies and parameters with the same name are overwritten.
              </p>
            ),
            confirmLabel: 'Import',
            typeToConfirm: requiresTypedConfirmation(access.environment) ? connId : undefined,
          }}
          busy={importDefinitions.isPending}
          error={importDefinitions.isError ? problemText(importDefinitions.error) : undefined}
          onCancel={() => setConfirming(false)}
          onConfirm={() => importDefinitions.mutate(file)}
        />
      )}
    </div>
  );
}
