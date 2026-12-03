import { Plus, Trash2 } from 'lucide-react';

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
}) {
  const entries = Object.entries(variables);
  const replace = (index: number, key: string, value: string) =>
    onChange(Object.fromEntries(entries.map((e, i) => (i === index ? [key, value] : e))));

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
      {entries.map(([key, value], i) => (
        <div key={i} className="variable-row">
          <input
            className="input input--mono"
            aria-label={`Variable ${i + 1} name`}
            placeholder="name"
            value={key}
            onChange={(e) => replace(i, e.target.value, value)}
          />
          <input
            className="input input--mono"
            aria-label={`Variable ${i + 1} value`}
            placeholder="value"
            value={value}
            onChange={(e) => replace(i, key, e.target.value)}
          />
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            aria-label={`Remove variable ${key || i + 1}`}
            onClick={() => onChange(Object.fromEntries(entries.filter((_, n) => n !== i)))}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {unknown.length > 0 && (
        <span className="field__warning">
          Not defined, sent as written: {unknown.map((n) => `{{${n}}}`).join(', ')}
        </span>
      )}
    </section>
  );
}
