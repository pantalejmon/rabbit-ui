import { Plus, Trash2 } from 'lucide-react';
import type {
  DraftIssue,
  HeaderRow,
  HeaderType,
  MessageDraft,
} from '@rabbit-ui/core/messages/draft.dto';

const TYPES: readonly HeaderType[] = ['string', 'number', 'boolean'];

/** Message headers as typed rows: the broker sees numbers and booleans, not their text. */
export function HeadersEditor({
  draft,
  issues,
  onChange,
}: {
  draft: MessageDraft;
  issues: readonly DraftIssue[];
  onChange: (draft: MessageDraft) => void;
}) {
  const rows = draft.headers;
  const setRows = (headers: HeaderRow[]) => onChange({ ...draft, headers });
  const update = (index: number, patch: Partial<HeaderRow>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <section className="form-section">
      <div className="form-section__head">
        <h3 className="form-section__title">Headers</h3>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setRows([...rows, { key: '', type: 'string', value: '' }])}
        >
          <Plus /> Add header
        </button>
      </div>
      {rows.length === 0 && <p className="field__hint">No headers.</p>}
      {rows.map((row, i) => {
        const errors = issues.filter((issue) => issue.field === `headers.${i}`);
        return (
          <div key={i} className="header-row">
            <input
              className="input input--mono"
              aria-label={`Header ${i + 1} name`}
              placeholder="name"
              value={row.key}
              aria-invalid={errors.length > 0 ? true : undefined}
              onChange={(e) => update(i, { key: e.target.value })}
            />
            <select
              className="input"
              aria-label={`Header ${i + 1} type`}
              value={row.type}
              onChange={(e) => {
                const type = e.target.value as HeaderType;
                update(i, { type, ...(type === 'boolean' ? { value: 'true' } : {}) });
              }}
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {row.type === 'boolean' ? (
              <select
                className="input input--mono"
                aria-label={`Header ${i + 1} value`}
                value={row.value}
                onChange={(e) => update(i, { value: e.target.value })}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : (
              <input
                className="input input--mono"
                aria-label={`Header ${i + 1} value`}
                inputMode={row.type === 'number' ? 'decimal' : undefined}
                placeholder="value"
                value={row.value}
                onChange={(e) => update(i, { value: e.target.value })}
              />
            )}
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              aria-label={`Remove header ${row.key || i + 1}`}
              onClick={() => setRows(rows.filter((_, n) => n !== i))}
            >
              <Trash2 />
            </button>
            {errors.map((e) => (
              <span key={e.message} className="field__error header-row__error">
                {e.message}
              </span>
            ))}
          </div>
        );
      })}
    </section>
  );
}
