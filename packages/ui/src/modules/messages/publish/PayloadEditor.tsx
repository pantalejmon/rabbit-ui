import { useRef } from 'react';
import { FileUp, WandSparkles } from 'lucide-react';
import type { DraftIssue, MessageDraft, PayloadFormat } from '@rabbit-ui/core/messages/draft.dto';
import { base64ToBytes, bytesToBase64, isBase64 } from '@rabbit-ui/core/messages/payload.logic';
import { fmtBytes } from '@platform/format/format.util';
import type { JSX } from 'react';

const FORMATS: ReadonlyArray<{ value: PayloadFormat; label: string; hint: string }> = [
  { value: 'json', label: 'JSON', hint: 'Checked before publishing.' },
  { value: 'text', label: 'Text', hint: 'Sent as UTF-8.' },
  {
    value: 'base64',
    label: 'Binary',
    hint: 'Base64 text, decoded by the broker. Load a file to send it as it is.',
  },
];
const JSON_INDENT = 2;

export function PayloadEditor({
  draft,
  issues,
  onChange,
}: {
  draft: MessageDraft;
  issues: readonly DraftIssue[];
  onChange: (draft: MessageDraft) => void;
}): JSX.Element {
  const fileInput = useRef<HTMLInputElement>(null);
  const error = issues.find((issue) => issue.field === 'payload')?.message;
  const format = FORMATS.find((format) => format.value === draft.payloadFormat)!;
  const binary = draft.payloadFormat === 'base64' && isBase64(draft.payload);
  const sizeBytes = binary
    ? base64ToBytes(draft.payload).length
    : new TextEncoder().encode(draft.payload).length;

  const prettify = () => {
    try {
      onChange({ ...draft, payload: JSON.stringify(JSON.parse(draft.payload), null, JSON_INDENT) });
    } catch {
      // invalid JSON is already reported under the editor
    }
  };
  const loadFile = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    onChange({ ...draft, payload: bytesToBase64(bytes), payloadFormat: 'base64' });
  };

  return (
    <section className="form-section">
      <div className="form-section__head">
        <h3 className="form-section__title">Payload</h3>
        <div className="form-section__actions">
          <div className="segmented" role="group" aria-label="Payload format">
            {FORMATS.map((format) => (
              <button
                type="button"
                key={format.value}
                aria-pressed={draft.payloadFormat === format.value}
                onClick={() => onChange({ ...draft, payloadFormat: format.value })}
              >
                {format.label}
              </button>
            ))}
          </div>
          {draft.payloadFormat === 'json' && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={prettify}>
              <WandSparkles /> Format
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            hidden
            onChange={(event) => {
              const picked = event.target.files?.[0];
              if (picked) {
                void loadFile(picked);
              }
              event.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => fileInput.current?.click()}
          >
            <FileUp /> Load file
          </button>
        </div>
      </div>
      <textarea
        className="textarea payload-editor"
        aria-label="Payload"
        aria-invalid={error ? true : undefined}
        spellCheck={false}
        value={draft.payload}
        onChange={(event) => onChange({ ...draft, payload: event.target.value })}
      />
      {error ? (
        <span className="field__error">{error}</span>
      ) : (
        <span className="field__hint">
          {format.hint} {fmtBytes(sizeBytes)}.
        </span>
      )}
    </section>
  );
}
