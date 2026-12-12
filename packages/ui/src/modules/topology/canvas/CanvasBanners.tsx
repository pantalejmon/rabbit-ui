import { Panel } from '@xyflow/react';
import { Pencil, Undo2 } from 'lucide-react';
import type { ClientLayer } from '@rabbit-ui/core/topology/clients.dto';
import { problemText } from '@platform/api/http.util';
import { fmtInt } from '@platform/format/format.util';
import { PALETTE_MODIFIER } from '@platform/shell/palette/usePaletteShortcut';
import type { FocusState } from '../view-graph.dto';
import type { JSX } from 'react';

/** Why the clients layer is incomplete – nothing when it is not. */
function clientsNotices(clients: ClientLayer | undefined, problem: unknown): string[] {
  if (problem) {
    return [`Clients could not be loaded: ${problemText(problem)}`];
  }
  if (!clients) {
    return [];
  }
  // with nothing connected, which publishers could not be drawn does not matter
  const none = clients.clients.length === 0;
  const notices: string[] = [];
  if (none) {
    notices.push(
      'No clients are connected to this virtual host right now; they appear here as they connect.',
    );
  }
  if (clients.ownConnectionsOnly) {
    notices.push(
      "Only this user's own clients are drawn: seeing all of them needs the monitoring tag.",
    );
  }
  if (none) {
    return notices;
  }
  if (clients.publishers === 'detailed-rates-off') {
    notices.push(
      'Publishers are not drawn: the broker keeps per-channel statistics only with management.rates_mode = detailed.',
    );
  } else if (clients.skippedChannels > 0) {
    notices.push(`Publishers of ${clients.skippedChannels} less busy channels are not drawn.`);
  }
  return notices;
}

/**
 * One-line notices at the top of the canvas: edit mode is on, only part of the graph is shown,
 * or the clients layer is incomplete.
 */
export function CanvasBanners({
  editing,
  focus,
  onShowAll,
  clients,
  clientsProblem,
  autoGrouped,
  onShowAllObjects,
  onUndoReset,
}: {
  editing: boolean;
  focus: FocusState | null;
  onShowAll: () => void;
  /** The object count, when the graph was grouped because it is large. */
  autoGrouped?: number | undefined;
  onShowAllObjects?: () => void;
  clients?: ClientLayer | undefined;
  clientsProblem?: unknown;
  /** Set for a few seconds after _Reset layout_ discarded dragged positions. */
  onUndoReset?: (() => void) | undefined;
}): JSX.Element | null {
  const notices = clientsNotices(clients, clientsProblem);
  if (!editing && !focus && autoGrouped === undefined && !onUndoReset && notices.length === 0) {
    return null;
  }
  return (
    <Panel position="top-center" className="topo__banners">
      {editing && (
        <div className="topo__banner topo__banner--edit">
          <Pencil /> Editing. Drag from an exchange to a queue or exchange to bind. Changes go
          straight to the broker.
        </div>
      )}
      {focus && (
        <div className="topo__banner">
          Showing {focus.depth} {focus.depth === 1 ? 'hop' : 'hops'}{' '}
          {focus.direction === 'both' ? 'around' : focus.direction} the selection
          <button className="btn btn--ghost btn--sm" onClick={onShowAll}>
            Show all
          </button>
        </div>
      )}
      {autoGrouped !== undefined && (
        <div className="topo__banner">
          {fmtInt(autoGrouped)} objects, grouped by name prefix so the graph stays readable.
          Double-click a group, search or press {PALETTE_MODIFIER} K to open single objects.
          <button className="btn btn--ghost btn--sm" onClick={onShowAllObjects}>
            Show all objects
          </button>
        </div>
      )}
      {onUndoReset && (
        <div className="topo__banner" role="status">
          Dragged positions reset.
          <button className="btn btn--ghost btn--sm" onClick={onUndoReset}>
            <Undo2 /> Undo
          </button>
        </div>
      )}
      {notices.map((text) => (
        <div key={text} className="topo__banner">
          {text}
        </div>
      ))}
    </Panel>
  );
}
