import { Plus, Trash2 } from 'lucide-react';
import type { JSX } from 'react';

/**
 * Custom `{{name}}` values. Built-ins need no definition: `{{uuid}}` (new per
 * use), `{{now}}` (ISO time) and `{{seq}}` (position in the batch).
 */
export function VariablesEditor({
  variables,
  unknown,
  onChange,
}: {
  variables: Record<string, string>;
  /** Placeholders used but not defined – they would be sent literally. */
  unknown: readonly string[];
  onChange: (variables: Record<string, string>) => void;
}): JSX.Element {
  const entries = Object.entries(variables);
  const replace = (index: number, key: string, value: string) =>
    onChange(
      Object.fromEntries(
        entries.map((entry, position) => (position === index ? [key, value] : entry)),
      ),
    );

  return (
    <section className="form-section">
      <div className="form-section__head">
        <h3 className="form-section__title">Variables</h3>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={'' in variables}
          onClick={() => onChange({ ...variables, '': '' })}
        >
          <Plus /> Add variable
        </button>
      </div>
      <p className="field__hint">
        Use <code>{'{{uuid}}'}</code>, <code>{'{{now}}'}</code>, <code>{'{{seq}}'}</code> or your
        own <code>{'{{name}}'}</code> in the routing key, payload, ids, type and header values.
      </p>
      {entries.map(([key, value], position) => (
        <div key={position} className="variable-row">
          <input
            className="input input--mono"
            aria-label={`Variable ${position + 1} name`}
            placeholder="name"
            value={key}
            onChange={(event) => replace(position, event.target.value, value)}
          />
          <input
            className="input input--mono"
            aria-label={`Variable ${position + 1} value`}
            placeholder="value"
            value={value}
            onChange={(event) => replace(position, key, event.target.value)}
          />
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            aria-label={`Remove variable ${key || position + 1}`}
            onClick={() =>
              onChange(Object.fromEntries(entries.filter((_, index) => index !== position)))
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {unknown.length > 0 && (
        <span className="field__warning">
          Not defined, sent as written: {unknown.map((name) => `{{${name}}}`).join(', ')}
        </span>
      )}
    </section>
  );
}
