import type { JSX } from 'react';
/** The given fields of each side, as JSON, next to each other. */
export function FieldsDiff({
  fields,
  source,
  target,
}: {
  fields: readonly string[];
  source: Record<string, unknown> | undefined;
  target: Record<string, unknown> | undefined;
}): JSX.Element {
  const pick = (record: Record<string, unknown> | undefined) =>
    record
      ? JSON.stringify(
          Object.fromEntries(fields.map((field) => [field, record[field] ?? null])),
          null,
          2,
        )
      : '–';
  return (
    <div className="compare-fields__sides">
      <div>
        <span className="text-3 small">Source</span>
        <pre className="mono">{pick(source)}</pre>
      </div>
      <div>
        <span className="text-3 small">Target</span>
        <pre className="mono">{pick(target)}</pre>
      </div>
    </div>
  );
}
