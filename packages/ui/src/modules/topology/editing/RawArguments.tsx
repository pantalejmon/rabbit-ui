import { Plus, Trash2 } from 'lucide-react';
import type { ArgumentRow } from './raw-arguments';

/** Free-form key/value rows; numbers and booleans are detected on save. */
export function RawArguments({
  rows,
  onChange,
  keyPlaceholder = 'x-argument',
  addLabel = 'Add argument',
}: {
  rows: ArgumentRow[];
  onChange: (rows: ArgumentRow[]) => void;
  keyPlaceholder?: string;
  addLabel?: string;
}) {
  const set = (index: number, patch: Partial<ArgumentRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="raw-args">
      {rows.map((row, index) => (
        <div key={index} className="raw-args__row">
          <input
            className="input input--mono"
            value={row.key}
            placeholder={keyPlaceholder}
            aria-label="Key"
            onChange={(e) => set(index, { key: e.target.value })}
          />
          <input
            className="input input--mono"
            value={row.value}
            placeholder="Value"
            aria-label={`Value of ${row.key || 'key'}`}
            onChange={(e) => set(index, { value: e.target.value })}
          />
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            aria-label="Remove"
            title="Remove"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn--ghost btn--sm raw-args__add"
        onClick={() => onChange([...rows, { key: '', value: '' }])}
      >
        <Plus /> {addLabel}
      </button>
    </div>
  );
}
