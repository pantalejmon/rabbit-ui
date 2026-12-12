import { Plus, Trash2 } from 'lucide-react';
import type { PolicyKeySpec } from '@rabbit-ui/core/policies/policy-keys.dto';
import { specOf, type DefinitionRow } from './policy-definition';

/** Key/value editor for a policy definition with the keys RabbitMQ understands. */
export function DefinitionEditor({
  rows,
  keys,
  onChange,
}: {
  rows: DefinitionRow[];
  keys: PolicyKeySpec[];
  onChange: (rows: DefinitionRow[]) => void;
}) {
  const set = (index: number, patch: Partial<DefinitionRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="raw-args">
      {rows.map((row, index) => {
        const spec = specOf(row.key);
        return (
          <div key={index} className="raw-args__row">
            <select
              className="input input--mono"
              value={row.key}
              onChange={(e) => set(index, { key: e.target.value })}
              aria-label="Key"
            >
              <option value="">Choose a key</option>
              {keys.map((k) => (
                <option key={k.key} value={k.key} title={k.help}>
                  {k.key}
                </option>
              ))}
              {row.key && !keys.some((k) => k.key === row.key) && (
                <option value={row.key}>{row.key}</option>
              )}
            </select>
            {spec?.type === 'enum' ? (
              <select
                className="input"
                value={row.value}
                onChange={(e) => set(index, { value: e.target.value })}
                aria-label={`Value of ${row.key}`}
              >
                <option value="" />
                {spec.options?.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            ) : (
              <input
                className="input input--mono"
                value={row.value}
                placeholder={spec?.help}
                onChange={(e) => set(index, { value: e.target.value })}
                aria-label={`Value of ${row.key || 'key'}`}
              />
            )}
            <button
              type="button"
              className="btn btn--ghost btn--icon btn--sm"
              aria-label="Remove key"
              title="Remove key"
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <Trash2 />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => onChange([...rows, { key: '', value: '' }])}
      >
        <Plus /> Add key
      </button>
    </div>
  );
}
