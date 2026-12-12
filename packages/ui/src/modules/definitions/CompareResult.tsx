import { useMemo, useState } from 'react';
import { Download, List, Network, ChevronRight } from 'lucide-react';
import { alignmentDefinitions } from '@rabbit-ui/core/definitions/compare.logic';
import type {
  CompareAction,
  CompareItem,
  CompareStatus,
} from '@rabbit-ui/core/definitions/compare.dto';
import type { CompareGraph } from '@rabbit-ui/core/definitions/compare-graph.dto';
import { downloadJson } from '@platform/files/download.util';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { Badge } from '@platform/ui/Badge';
import { Panel } from '@platform/ui/Panel';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import { CompareGraphView } from './CompareGraphView';
import { FieldsDiff } from './FieldsDiff';
import type { JSX } from 'react';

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
  import: (item) => (item.status === 'changed' ? 'Import overwrites it' : 'Import creates it'),
  recreate: () => 'Delete and recreate – an import keeps the old one',
  manual: (item) =>
    item.status === 'only-target'
      ? 'Delete by hand if it should go'
      : 'Password masked – create it by hand',
  none: () => '',
};

type ResultView = 'list' | 'graph';

/** The comparison as a list or a graph, with the definitions file that aligns the target. */
export function CompareResult({
  items,
  graph,
  sourceName,
  targetName,
  fileName,
}: {
  items: CompareItem[];
  graph: CompareGraph;
  sourceName: string;
  targetName: string;
  fileName: string;
}): JSX.Element {
  const [showSame, setShowSame] = useState(false);
  const [view, setView] = useLocalStorage<ResultView>('rabbit-ui.compare.view', 'list');
  const counts = useMemo(() => {
    const counts: Record<CompareStatus, number> = {
      'only-source': 0,
      'only-target': 0,
      changed: 0,
      same: 0,
    };
    for (const item of items) {
      counts[item.status]++;
    }
    return counts;
  }, [items]);
  const shown = showSame ? items : items.filter((item) => item.status !== 'same');
  const importable = items.filter((item) => item.action === 'import').length;
  const byHand = items.filter(
    (item) => item.action === 'recreate' || item.action === 'manual',
  ).length;

  return (
    <Panel
      title={`${sourceName} compared with ${targetName}`}
      meta={
        <span className="badge-row">
          <span className="segmented" role="group" aria-label="Show as">
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
              <List /> List
            </button>
            <button type="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}>
              <Network /> Graph
            </button>
          </span>
          <Badge tone="ok">{counts['only-source']} only in source</Badge>
          <Badge tone="err">{counts['only-target']} only in target</Badge>
          <Badge tone="warn">{counts.changed} changed</Badge>
          <Badge>{counts.same} same</Badge>
        </span>
      }
      flush
    >
      {view === 'graph' ? (
        <CompareGraphView graph={graph} showSame={showSame} />
      ) : shown.length === 0 ? (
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
                          <ChevronRight className="summary-chevron" aria-hidden />
                          Differs in {item.fields.join(', ')}
                        </summary>
                        <FieldsDiff
                          fields={item.fields}
                          source={item.source}
                          target={item.target}
                        />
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
            onChange={(event) => setShowSame(event.target.checked)}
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
