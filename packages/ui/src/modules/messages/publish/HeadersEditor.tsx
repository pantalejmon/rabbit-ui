import { Plus, Trash2 } from 'lucide-react';
import type {
  DraftIssue,
  HeaderRow,
  HeaderType,
  MessageDraft,
} from '@rabbit-ui/core/messages/draft.dto';
import type { JSX } from 'react';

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
}): JSX.Element {
  const rows = draft.headers;
  const setRows = (headers: HeaderRow[]) => onChange({ ...draft, headers });
  const update = (index: number, patch: Partial<HeaderRow>) =>
    setRows(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));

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
      {rows.map((row, position) => {
        const errors = issues.filter((issue) => issue.field === `headers.${position}`);
        return (
          <div key={position} className="header-row">
            <input
              className="input input--mono"
              aria-label={`Header ${position + 1} name`}
              placeholder="name"
              value={row.key}
              aria-invalid={errors.length > 0 ? true : undefined}
              onChange={(event) => update(position, { key: event.target.value })}
            />
            <select
              className="input"
              aria-label={`Header ${position + 1} type`}
              value={row.type}
              onChange={(event) => {
                const type = event.target.value as HeaderType;
                update(position, { type, ...(type === 'boolean' ? { value: 'true' } : {}) });
              }}
            >
              {TYPES.map((headerType) => (
                <option key={headerType} value={headerType}>
                  {headerType}
                </option>
              ))}
            </select>
            {row.type === 'boolean' ? (
              <select
                className="input input--mono"
                aria-label={`Header ${position + 1} value`}
                value={row.value}
                onChange={(event) => update(position, { value: event.target.value })}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : (
              <input
                className="input input--mono"
                aria-label={`Header ${position + 1} value`}
                inputMode={row.type === 'number' ? 'decimal' : undefined}
                placeholder="value"
                value={row.value}
                onChange={(event) => update(position, { value: event.target.value })}
              />
            )}
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              aria-label={`Remove header ${row.key || position + 1}`}
              onClick={() => setRows(rows.filter((_, index) => index !== position))}
            >
              <Trash2 />
            </button>
            {errors.map((error) => (
              <span key={error.message} className="field__error header-row__error">
                {error.message}
              </span>
            ))}
          </div>
        );
      })}
    </section>
  );
}
