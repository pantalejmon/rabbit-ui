import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  alignmentDefinitions,
  type CompareAction,
  type CompareItem,
  type CompareStatus,
} from '@rabbit-ui/core/definitions/compare';
import { downloadJson } from '@platform/files/download';
import { Badge } from '@platform/ui/Badge';
import { Panel } from '@platform/ui/Panel';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone';

const STATUS_TONE: Record<CompareStatus, Tone> = {
  'only-source': 'ok',
  'only-target': 'err',
  changed: 'warn',
  same: 'off',
};
const STATUS_LABEL: Record<CompareStatus, string> = {
  'only-source': 'Only in source',
  'only-target': 'Only in target',
  changed: 'Changed',
  same: 'Same',
};
const ACTION_TEXT: Record<CompareAction, (item: CompareItem) => string> = {
  import: (i) => (i.status === 'changed' ? 'Import overwrites it' : 'Import creates it'),
  recreate: () => 'Delete and recreate – an import keeps the old one',
  manual: (i) =>
    i.status === 'only-target'
      ? 'Delete by hand if it should go'
      : 'Password masked – create it by hand',
  none: () => '',
};

const pick = (o: Record<string, unknown> | undefined, fields: readonly string[]) =>
  JSON.stringify(Object.fromEntries(fields.map((f) => [f, o?.[f] ?? null])), null, 2);

/** The comparison as a list, with the definitions file that aligns the target. */
export function CompareResult({
  items,
  sourceName,
  targetName,
  fileName,
}: {
  items: CompareItem[];
  sourceName: string;
  targetName: string;
  fileName: string;
}) {
  const [showSame, setShowSame] = useState(false);
  const counts = useMemo(() => {
    const c: Record<CompareStatus, number> = {
      'only-source': 0,
      'only-target': 0,
      changed: 0,
      same: 0,
    };
    for (const item of items) {
      c[item.status]++;
    }
    return c;
  }, [items]);
  const shown = showSame ? items : items.filter((i) => i.status !== 'same');
  const importable = items.filter((i) => i.action === 'import').length;
  const byHand = items.filter((i) => i.action === 'recreate' || i.action === 'manual').length;

  return (
    <Panel
      title={`${sourceName} compared with ${targetName}`}
      meta={
        <span className="badge-row">
          <Badge tone="ok">{counts['only-source']} only in source</Badge>
          <Badge tone="err">{counts['only-target']} only in target</Badge>
          <Badge tone="warn">{counts.changed} changed</Badge>
          <Badge>{counts.same} same</Badge>
        </span>
      }
      flush
    >
      {shown.length === 0 ? (
        <p className="panel__empty">
          {items.length === 0
            ? 'Neither side has exchanges, queues, bindings, policies or parameters.'
            : 'No differences – the target matches the source.'}
        </p>
      ) : (
        <div className="table-wrap definitions-preview">
          <table className="table table--top">
            <thead>
              <tr>
                <th>Status</th>
                <th>Kind</th>
                <th>Object</th>
                <th>To align the target</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={`${item.kind}:${item.key}`}>
                  <td>
                    <span className="cell-primary">
                      <StatusDot tone={STATUS_TONE[item.status]} /> {STATUS_LABEL[item.status]}
                    </span>
                  </td>
                  <td className="text-2">{item.kind}</td>
                  <td>
                    <span className="mono">{item.label}</span>
                    {item.fields && (
                      <details className="compare-fields">
                        <summary className="text-2 small">
                          Differs in {item.fields.join(', ')}
                        </summary>
                        <div className="compare-fields__sides">
                          <div>
                            <span className="text-3 small">Source</span>
                            <pre className="mono">{pick(item.source, item.fields)}</pre>
                          </div>
                          <div>
                            <span className="text-3 small">Target</span>
                            <pre className="mono">{pick(item.target, item.fields)}</pre>
                          </div>
                        </div>
                      </details>
                    )}
                  </td>
                  <td className="text-2 small">{ACTION_TEXT[item.action](item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="panel__footer">
        <label className="check">
          <input
            type="checkbox"
            checked={showSame}
            onChange={(e) => setShowSame(e.target.checked)}
          />{' '}
          Show unchanged
        </label>
        <span style={{ flex: 1 }} />
        <span className="text-2 small">
          {importable} {importable === 1 ? 'item' : 'items'} in the file
          {byHand > 0 && `, ${byHand} to do by hand`}
        </span>
        <button
          className="btn btn--primary"
          disabled={importable === 0}
          onClick={() => downloadJson(fileName, alignmentDefinitions(items))}
          title="Definitions that create and update in the target what the source has"
        >
          <Download /> Alignment file
        </button>
      </div>
    </Panel>
  );
}
