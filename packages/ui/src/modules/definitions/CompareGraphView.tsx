import { TopologyCanvas } from '@modules/topology/canvas/TopologyCanvas';
import { StatsStore } from '@modules/topology/live/stats.store';
import '@modules/topology/topology.css';
import { useGraphLayout } from '@modules/topology/useGraphLayout';
import type { CompareGraph } from '@rabbit-ui/core/definitions/compare-graph.dto';
import type { CompareStatus } from '@rabbit-ui/core/definitions/compare.dto';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import { Panel as FlowPanel, ReactFlowProvider } from '@xyflow/react';
import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Highlight } from '@modules/topology/canvas/canvas-context.dto';
import type { GraphEdge } from '@modules/topology/canvas/edges.dto';
import type { CanvasHandlers } from '@modules/topology/canvas/topology-canvas.dto';
import { CanvasContext } from '@modules/topology/canvas/useCanvas';
import { FieldsDiff } from './FieldsDiff';
import type { JSX } from 'react';

const POSITIONS_KEY = 'rabbit-ui.compare.positions';

const STATUS_TEXT: Record<CompareStatus, string> = {
  'only-source': 'Only in the source – missing in the target',
  'only-target': 'Only in the target – not in the source',
  changed: 'On both sides, with different properties',
  same: 'The same on both sides',
};

/** Both sides as one graph, each node and edge marked by how it differs. */
export function CompareGraphView(props: { graph: CompareGraph; showSame: boolean }): JSX.Element {
  return (
    <ReactFlowProvider>
      <Graph {...props} />
    </ReactFlowProvider>
  );
}

function Graph({ graph, showSame }: { graph: CompareGraph; showSame: boolean }) {
  const [selected, setSelected] = useState<string | undefined>();
  const [store] = useState(() => new StatsStore());
  const view = graph.topology;
  const selectedNode = view.nodes.find((node) => node.id === selected);
  const layout = useGraphLayout(view, POSITIONS_KEY, selectedNode?.id);

  // without unchanged objects shown, they stay for context but dimmed
  const highlight = useMemo<Highlight | null>(() => {
    if (showSame) {
      return null;
    }
    const differs = (id: string) => graph.marks[id]?.status !== 'same';
    return {
      nodes: new Set(view.nodes.map((node) => node.id).filter(differs)),
      edges: new Set(view.edges.map((edge) => edge.id).filter(differs)),
    };
  }, [graph, view, showSame]);

  const edges = useMemo<GraphEdge[]>(
    () =>
      view.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'topology',
        data: { edge: edge },
        selected: edge.id === selected,
      })),
    [view, selected],
  );

  useEffect(() => {
    if (!selected) {
      return;
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setSelected(undefined);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const handlers: CanvasHandlers = {
    onSelectNode: setSelected,
    onSelectEdge: setSelected,
    onClearSelection: () => setSelected(undefined),
    onHover: () => undefined,
    onExpandGroup: () => undefined,
    onMoveNode: layout.savePosition,
    onBind: () => undefined,
    onFit: layout.refit,
  };

  if (view.nodes.length === 0) {
    return <p className="panel__empty">Neither side has exchanges or queues to draw.</p>;
  }
  return (
    <CanvasContext.Provider
      value={{
        store,
        highlight,
        ratesAvailable: false,
        marks: graph.marks,
        onSelectEdge: setSelected,
      }}
    >
      <div className="compare-graph">
        <TopologyCanvas
          view={view}
          nodes={layout.nodes}
          labelMaxPx={layout.labelMaxPx}
          edges={edges}
          onNodesChange={layout.onNodesChange}
          editing={false}
          handlers={handlers}
          legend={<DiffLegend />}
        >
          {selected && (
            <FlowPanel position="top-right">
              <Details graph={graph} id={selected} onClose={() => setSelected(undefined)} />
            </FlowPanel>
          )}
        </TopologyCanvas>
      </div>
    </CanvasContext.Provider>
  );
}

function Details({ graph, id, onClose }: { graph: CompareGraph; id: string; onClose: () => void }) {
  const mark = graph.marks[id];
  const node = graph.topology.nodes.find((node) => node.id === id);
  const edge = graph.topology.edges.find((edge) => edge.id === id);
  if (!mark || (!node && !edge)) {
    return null;
  }
  const sides = mark.target ?? mark.source;
  const title = node
    ? `${node.kind} ${displayName(node)}`
    : `${edge!.kind} from ${String(sides?.from)} to ${String(sides?.to)}`;
  const fields = mark.fields ?? Object.keys(sides ?? {});
  return (
    <section className="compare-graph__details" aria-label="Difference">
      <header>
        <h3 className="mono truncate" title={title}>
          {title}
        </h3>
        <button
          className="btn btn--ghost btn--icon btn--sm"
          onClick={onClose}
          aria-label="Close"
          title="Close (Esc)"
        >
          <X />
        </button>
      </header>
      <p className="text-2 small">{STATUS_TEXT[mark.status]}</p>
      {mark.fields && <p className="text-2 small">Differs in {mark.fields.join(', ')}</p>}
      {fields.length > 0 && (
        <div className="compare-fields">
          <FieldsDiff fields={fields} source={mark.source} target={mark.target} />
        </div>
      )}
    </section>
  );
}

function DiffLegend() {
  return (
    <div className="topo__legend" aria-label="Legend">
      <span>
        <span className="legend-diff legend-diff--only-source" aria-hidden /> Only in source
      </span>
      <span>
        <span className="legend-diff legend-diff--only-target" aria-hidden /> Only in target
      </span>
      <span>
        <span className="legend-diff legend-diff--changed" aria-hidden /> Changed
      </span>
      <span>
        <span className="legend-diff" aria-hidden /> Same
      </span>
    </div>
  );
}
