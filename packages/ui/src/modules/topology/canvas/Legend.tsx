import { Info, X } from 'lucide-react';
import type { EdgeKind } from '@rabbit-ui/core/topology/model.dto';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { EdgeSwatch } from './EdgeSwatch';
import type { JSX } from 'react';

const EDGE_ROWS: ReadonlyArray<[EdgeKind, string]> = [
  ['binding', 'Binding'],
  ['dead-letter', 'Dead-letter'],
  ['alternate', 'Alternate exchange'],
  ['shovel', 'Shovel'],
  ['federation', 'Federation'],
];

/**
 * What the canvas colours and line styles mean – only the edge kinds on the graph (all when
 * `kinds` is unset), the clients layer only when it is shown. It folds into a button, per viewer.
 */
export function Legend({
  clients = false,
  kinds,
}: {
  clients?: boolean;
  kinds?: ReadonlySet<EdgeKind>;
}): JSX.Element {
  const [open, setOpen] = useLocalStorage('rabbit-ui.topology.legend', true);
  if (!open) {
    return (
      <button className="btn btn--sm topo__legend-toggle" onClick={() => setOpen(true)}>
        <Info /> Legend
      </button>
    );
  }
  return (
    <div className="topo__legend topo__legend--closable" aria-label="Legend">
      <span>
        <span className="legend-node legend-node--exchange" aria-hidden /> Exchange
      </span>
      <span>
        <span className="legend-node legend-node--queue" aria-hidden /> Queue
      </span>
      <span>
        <span className="legend-node legend-node--warn" aria-hidden /> Messages without consumer
      </span>
      {EDGE_ROWS.filter(([kind]) => !kinds || kinds.has(kind)).map(([kind, label]) => (
        <span key={kind}>
          <EdgeSwatch kind={kind} /> {label}
        </span>
      ))}
      {clients && (
        <>
          <span>
            <span className="legend-node legend-node--client" aria-hidden /> Client
          </span>
          <span>
            <EdgeSwatch kind="publish" /> Publishes
          </span>
          <span>
            <EdgeSwatch kind="consume" /> Consumes
          </span>
        </>
      )}
      <button
        className="btn btn--ghost btn--icon btn--sm topo__legend-close"
        onClick={() => setOpen(false)}
        aria-label="Hide legend"
      >
        <X />
      </button>
    </div>
  );
}
