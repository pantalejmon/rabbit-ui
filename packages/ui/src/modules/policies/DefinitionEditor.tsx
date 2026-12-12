import { Plus, Trash2 } from 'lucide-react';
import type { PolicyKeySpec } from '@rabbit-ui/core/policies/policy-keys.dto';
import { specOf } from './policy-definition.logic';
import type { DefinitionRow } from './policy-definition.dto';
import type { JSX } from 'react';

/** Key/value editor for a policy definition with the keys RabbitMQ understands. */
export function DefinitionEditor({
  rows,
  keys,
  onChange,
}: {
  rows: DefinitionRow[];
  keys: PolicyKeySpec[];
  onChange: (rows: DefinitionRow[]) => void;
}): JSX.Element {
  const set = (index: number, patch: Partial<DefinitionRow>) =>
    onChange(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  return (
    <div className="raw-args">
      {rows.map((row, index) => {
        const spec = specOf(row.key);
        return (
          <div key={index} className="raw-args__row">
            <select
              className="input input--mono"
              value={row.key}
              onChange={(event) => set(index, { key: event.target.value })}
              aria-label="Key"
            >
              <option value="">Choose a key</option>
              {keys.map((key) => (
                <option key={key.key} value={key.key} title={key.help}>
                  {key.key}
                </option>
              ))}
              {row.key && !keys.some((key) => key.key === row.key) && (
                <option value={row.key}>{row.key}</option>
              )}
            </select>
            {spec?.type === 'enum' ? (
              <select
                className="input"
                value={row.value}
                onChange={(event) => set(index, { value: event.target.value })}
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
                onChange={(event) => set(index, { value: event.target.value })}
                aria-label={`Value of ${row.key || 'key'}`}
              />
            )}
            <button
              type="button"
              className="btn btn--ghost btn--icon btn--sm"
              aria-label="Remove key"
              title="Remove key"
              onClick={() => onChange(rows.filter((_, position) => position !== index))}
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
