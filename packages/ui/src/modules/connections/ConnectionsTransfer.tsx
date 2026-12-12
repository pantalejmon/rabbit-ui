import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import type { ImportConnectionsResult } from '@rabbit-ui/core/connections/transfer.dto';
import { problemText } from '@platform/api/http.util';
import { connectionsApi } from '@platform/connections/connections.api';
import { downloadJson } from '@platform/files/download.util';
import { Notice } from '@platform/ui/Notice';
import type { JSX } from 'react';

/** The server refuses larger request bodies. */
const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

class ImportFileError extends Error {}

async function readConnectionsFile(file: File): Promise<unknown> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new ImportFileError('The file is larger than 5 MB – not a connections export.');
  }
  try {
    return JSON.parse(await file.text());
  } catch {
    throw new ImportFileError('The file is not JSON – choose a rabbit-ui connections export.');
  }
}

/**
 * Export and import of connections (docs/configuration.md#import-and-export): the buttons, and
 * what the last import did. Export files never hold passwords or tokens.
 */
export function useConnectionsTransfer(canImport: boolean): {
  buttons: JSX.Element;
  notice: JSX.Element | null;
} {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ImportConnectionsResult>();
  const exporting = useMutation({
    mutationFn: connectionsApi.exportAll,
    onSuccess: (file) =>
      downloadJson(`rabbit-ui-connections-${file.exportedAt.slice(0, 10)}.json`, file),
  });
  const importing = useMutation({
    mutationFn: async (file: File) => connectionsApi.importFile(await readConnectionsFile(file)),
    onMutate: () => setResult(undefined),
    onSuccess: async (imported) => {
      setResult(imported);
      await queryClient.invalidateQueries({ queryKey: ['connections'] });
    },
  });

  const buttons = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const picked = event.target.files?.[0];
          if (picked) {
            importing.mutate(picked);
          }
          event.target.value = '';
        }}
      />
      <button
        className="btn"
        onClick={() => fileInput.current?.click()}
        disabled={!canImport || importing.isPending}
      >
        <Upload /> Import
      </button>
      <button className="btn" onClick={() => exporting.mutate()} disabled={exporting.isPending}>
        <Download /> Export
      </button>
    </>
  );

  const error = importing.error ?? exporting.error;
  const notice = error ? (
    <Notice tone="err" title={importing.error ? 'Import failed' : 'Export failed'}>
      {error instanceof ImportFileError ? error.message : problemText(error)}
    </Notice>
  ) : result ? (
    <ImportResult result={result} />
  ) : null;
  return { buttons, notice };
}

function ImportResult({ result }: { result: ImportConnectionsResult }) {
  const added = result.added.length;
  return (
    <Notice
      tone={result.skipped.length > 0 ? 'warn' : 'ok'}
      title={`Imported ${added} connection${added === 1 ? '' : 's'}`}
    >
      {added > 0 && (
        <p>Export files hold no passwords or tokens: edit each new connection to add its own.</p>
      )}
      {result.skipped.length > 0 && (
        <ul>
          {result.skipped.map((skipped) => (
            <li key={skipped.name}>
              Skipped {skipped.name}: {skipped.reason}
            </li>
          ))}
        </ul>
      )}
    </Notice>
  );
}
