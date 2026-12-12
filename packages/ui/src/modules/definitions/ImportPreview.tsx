import { useMemo } from 'react';
import type { DiffItem, DiffStatus } from '@rabbit-ui/core/definitions/diff.dto';
import { Badge } from '@platform/ui/Badge';
import { Panel } from '@platform/ui/Panel';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import type { JSX } from 'react';

const STATUS_TONE: Record<DiffStatus, Tone> = {
  create: 'ok',
  update: 'warn',
  conflict: 'err',
  same: 'off',
};
const STATUS_LABEL: Record<DiffStatus, string> = {
  create: 'New',
  update: 'Update',
  conflict: 'Conflict',
  same: 'Unchanged',
};

export const itemKey = (item: DiffItem): string => `${item.kind}:${item.key}`;

/** Diff of an uploaded definitions file against the broker, with a checkbox per item. */
export function ImportPreview({
  fileName,
  items,
  selected,
  onToggle,
  onImport,
  canImport,
}: {
  fileName: string;
  items: DiffItem[];
  selected: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onImport: () => void;
  canImport: boolean;
}): JSX.Element {
  const counts = useMemo(() => {
    const counts: Record<DiffStatus, number> = { create: 0, update: 0, conflict: 0, same: 0 };
    for (const item of items) {
      counts[item.status]++;
    }
    return counts;
  }, [items]);

  return (
    <Panel
      title={`Import preview of ${fileName}`}
      meta={
        <span className="badge-row">
          <Badge tone="ok">{counts.create} new</Badge>
          <Badge tone="warn">{counts.update} to update</Badge>
          <Badge tone="err">{counts.conflict} in conflict</Badge>
          <Badge>{counts.same} unchanged</Badge>
        </span>
      }
      flush
    >
      <div className="table-wrap definitions-preview">
        <table className="table table--top">
          <thead>
            <tr>
              <th className="cell-check">
                <span className="sr-only">Import</span>
              </th>
              <th>Status</th>
              <th>Kind</th>
              <th>Object</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={itemKey(item)}>
                <td className="cell-check">
                  <input
                    type="checkbox"
                    checked={selected.has(itemKey(item))}
                    disabled={item.status === 'same'}
                    onChange={() => onToggle(itemKey(item))}
                    aria-label={`Import ${item.label}`}
                  />
                </td>
                <td>
                  <span className="cell-primary">
                    <StatusDot tone={STATUS_TONE[item.status]} /> {STATUS_LABEL[item.status]}
                  </span>
                </td>
                <td className="text-2">{item.kind}</td>
                <td className="mono">{item.label}</td>
                <td className="text-2 small">{item.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel__footer">
        <span className="text-2">{selected.size} selected</span>
        <span style={{ flex: 1 }} />
        <button
          className="btn btn--primary"
          disabled={selected.size === 0 || !canImport}
          onClick={onImport}
        >
          Import selected
        </button>
      </div>
    </Panel>
  );
}
