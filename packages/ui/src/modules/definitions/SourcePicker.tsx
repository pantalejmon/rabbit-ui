import { Field } from '@platform/ui/Field';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { useVhosts } from '@platform/connections/useVhosts';
import { ALL_VHOSTS, FILE_VHOST, fileVhosts, type CompareSource } from './compare-sources';

/** Picks one side of a comparison: a connection and vhost, or a definitions file. */
export function SourcePicker({
  title,
  hint,
  value,
  onChange,
  connections,
}: {
  title: string;
  hint: string;
  value: CompareSource | undefined;
  onChange: (source: CompareSource | undefined) => void;
  connections: readonly ConnectionSummary[];
}) {
  const [fileError, setFileError] = useState<string | undefined>();
  const fileInput = useRef<HTMLInputElement>(null);
  const type = value?.type ?? 'connection';
  const connId = value?.type === 'connection' ? value.connId : (connections[0]?.id ?? '');
  const vhosts = useVhosts(type === 'connection' ? connId || undefined : undefined);

  const openFile = async (picked: File) => {
    try {
      const definitions = JSON.parse(await picked.text()) as Definitions;
      const [first] = fileVhosts(definitions);
      setFileError(undefined);
      onChange({ type: 'file', name: picked.name, definitions, vhost: first ?? ALL_VHOSTS });
    } catch (e) {
      setFileError(`${picked.name} is not valid JSON: ${(e as Error).message}`);
    }
  };

  const fileVhostNames = value?.type === 'file' ? fileVhosts(value.definitions) : [];

  return (
    <section className="compare-side" aria-label={title}>
      <h3 className="form-section__title">{title}</h3>
      <p className="field__hint">{hint}</p>
      <div className="segmented" role="group" aria-label={`${title}: kind`}>
        <button
          type="button"
          aria-pressed={type === 'connection'}
          onClick={() =>
            onChange(connId ? { type: 'connection', connId, vhost: ALL_VHOSTS } : undefined)
          }
        >
          Connection
        </button>
        <button
          type="button"
          aria-pressed={type === 'file'}
          onClick={() => {
            onChange(undefined);
            fileInput.current?.click();
          }}
        >
          Definitions file
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) {
            void openFile(picked);
          }
          e.target.value = '';
        }}
      />

      {type === 'connection' && value?.type !== 'file' && (
        <div className="form-grid">
          <Field label="Connection">
            <select
              className="input"
              value={connId}
              onChange={(e) =>
                onChange({ type: 'connection', connId: e.target.value, vhost: ALL_VHOSTS })
              }
            >
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Virtual host">
            <select
              className="input input--mono"
              value={value?.type === 'connection' ? value.vhost : ALL_VHOSTS}
              onChange={(e) => onChange({ type: 'connection', connId, vhost: e.target.value })}
            >
              <option value={ALL_VHOSTS}>All virtual hosts</option>
              {(vhosts.data ?? []).map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}

      {value?.type === 'file' && (
        <div className="form-grid">
          <Field label="File">
            <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
              <FileUp /> <span className="truncate">{value.name}</span>
            </button>
          </Field>
          <Field
            label="Virtual host"
            hint={
              value.vhost === FILE_VHOST
                ? 'A per-vhost export does not record its virtual host.'
                : undefined
            }
          >
            <select
              className="input input--mono"
              value={value.vhost}
              onChange={(e) => onChange({ ...value, vhost: e.target.value })}
            >
              {!fileVhostNames.includes(FILE_VHOST) && (
                <option value={ALL_VHOSTS}>All virtual hosts</option>
              )}
              {fileVhostNames.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      {fileError && <p className="field__error">{fileError}</p>}
    </section>
  );
}
