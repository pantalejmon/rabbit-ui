import { Panel } from '@xyflow/react';
import { Pencil } from 'lucide-react';
import type { FocusState } from '../useViewGraph';

/** One-line notices at the top of the canvas: edit mode is on, or only part of the graph is shown. */
export function CanvasBanners({
  editing,
  focus,
  onShowAll,
}: {
  editing: boolean;
  focus: FocusState | null;
  onShowAll: () => void;
}) {
  return (
    <>
      {editing && (
        <Panel position="top-center">
          <div className="topo__banner topo__banner--edit">
            <Pencil /> Editing. Drag from an exchange to a queue or exchange to bind. Changes go
            straight to the broker.
          </div>
        </Panel>
      )}
      {focus && (
        <Panel position="top-center">
          <div className="topo__banner">
            Showing {focus.depth} {focus.depth === 1 ? 'hop' : 'hops'}{' '}
            {focus.direction === 'both' ? 'around' : focus.direction} the selection
            <button className="btn btn--ghost btn--sm" onClick={onShowAll}>
              Show all
            </button>
          </div>
        </Panel>
      )}
    </>
  );
}
