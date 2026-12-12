import type { EdgeKind } from '@rabbit-ui/core/topology/model.dto';
import {
  FlaskConical,
  Group,
  Pencil,
  Plug,
  Plus,
  RotateCcw,
  Search,
  TriangleAlert,
} from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { EdgeSwatch } from './canvas/EdgeSwatch';
import { SourceIndicator } from './canvas/SourceIndicator';
import type { TopologyStream } from './live/topology-stream.dto';
import type { ToolbarActions, ToolbarState } from './topology-toolbar.dto';
import { EDGE_KINDS, EDGE_LABEL, OPTIONAL_EDGE_KINDS, toggleEdgeKind } from './view-filters.logic';
import type { JSX } from 'react';

/** Search, what to show, and the tools that work on the graph. */
export function TopologyToolbar({
  state,
  actions,
  edgeCounts,
  stream,
  searchRef,
  exportMenu,
}: {
  state: ToolbarState;
  actions: ToolbarActions;
  edgeCounts: Record<EdgeKind, number>;
  stream: TopologyStream;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Saving the graph as an image – needs the laid-out nodes, which the toolbar does not hold. */
  exportMenu?: ReactNode;
}): JSX.Element {
  const { filters } = state;
  const filterToggle = (
    key: 'hideDefaultExchange' | 'hideUnusedBuiltins' | 'hideExclusive',
    label: string,
    title: string,
  ) => (
    <button
      className="chip-toggle"
      aria-pressed={!filters[key]}
      onClick={() => actions.setFilters({ ...filters, [key]: !filters[key] })}
      title={title}
    >
      {label}
    </button>
  );

  return (
    <div className="topo__toolbar" role="toolbar" aria-label="Topology tools">
      <div className="input-with-icon topo__search">
        <Search />
        <input
          ref={searchRef}
          className="input"
          value={state.search}
          onChange={(event) => actions.setSearch(event.target.value)}
          placeholder="Search, or /regex/"
          aria-label="Search the topology"
        />
        {!state.search && <kbd>/</kbd>}
      </div>
      <div className="topo__group" role="group" aria-label="Edges">
        {EDGE_KINDS.filter(
          (edgeKind) => !OPTIONAL_EDGE_KINDS.includes(edgeKind) || edgeCounts[edgeKind] > 0,
        ).map((kind) => (
          <button
            key={kind}
            className="chip-toggle"
            aria-pressed={!filters.hiddenEdgeKinds.includes(kind)}
            onClick={() => actions.setFilters(toggleEdgeKind(filters, kind))}
          >
            <EdgeSwatch kind={kind} />
            {EDGE_LABEL[kind]}
            <span className="chip-toggle__count">{edgeCounts[kind]}</span>
          </button>
        ))}
      </div>
      <div className="topo__group" role="group" aria-label="Objects">
        {filterToggle(
          'hideDefaultExchange',
          'Default exchange',
          'Show the default exchange and its implicit binding to every queue',
        )}
        {filterToggle('hideUnusedBuiltins', 'amq.*', 'Show amq.* exchanges without bindings')}
        {filterToggle(
          'hideExclusive',
          'Exclusive queues',
          'Show exclusive (connection-owned) queues',
        )}
        <button
          className="chip-toggle"
          aria-pressed={filters.showClients ?? false}
          onClick={() => actions.setFilters({ ...filters, showClients: !filters.showClients })}
          title="Show the applications connected to this vhost, what they consume from and publish to"
        >
          <Plug /> Clients
        </button>
      </div>
      <div className="topo__group">
        <button
          className="chip-toggle"
          aria-pressed={state.grouping}
          onClick={actions.toggleGrouping}
          title="Collapse objects that share a name prefix, like orders.*"
        >
          <Group /> Group
        </button>
        <button
          className="chip-toggle"
          aria-pressed={state.simulating}
          onClick={actions.toggleSimulator}
          title="Trace where a message would be routed"
        >
          <FlaskConical /> Simulate
        </button>
        {state.canEdit && (
          <button
            className="chip-toggle chip-toggle--edit"
            aria-pressed={state.editing}
            onClick={actions.toggleEditing}
            title="Add exchanges and queues; drag from an exchange to bind"
          >
            <Pencil /> Edit
          </button>
        )}
        {state.editing && (
          <>
            <button className="chip-toggle" onClick={() => actions.create('exchange')}>
              <Plus /> Exchange
            </button>
            <button className="chip-toggle" onClick={() => actions.create('queue')}>
              <Plus /> Queue
            </button>
          </>
        )}
      </div>
      <span className="topo__spacer" />
      {state.findings > 0 && (
        <button
          className="chip-toggle chip-toggle--warn"
          aria-pressed={state.showFindings}
          onClick={actions.toggleFindings}
        >
          <TriangleAlert /> {state.findings} {state.findings === 1 ? 'finding' : 'findings'}
        </button>
      )}
      <button
        className="btn btn--ghost btn--icon btn--sm"
        onClick={actions.resetLayout}
        aria-label="Reset layout"
        title="Reset positions you dragged"
      >
        <RotateCcw />
      </button>
      {exportMenu}
      <SourceIndicator stream={stream} />
    </div>
  );
}
