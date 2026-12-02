import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Panel, useReactFlow } from '@xyflow/react';
import { Pencil } from 'lucide-react';
import { suggestGroups } from '@rabbit-ui/core/topology/grouping';
import type { TopologyNode } from '@rabbit-ui/core/topology/model';
import { useCapabilities } from '@platform/connections/queries';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { CanvasOverlay } from './canvas/CanvasOverlay';
import { CanvasContext } from './canvas/context';
import type { GraphEdge } from './canvas/edges';
import { FindingsPanel } from './canvas/FindingsPanel';
import { NODE_SIZE, type GraphNode } from './canvas/node-model';
import { TopologyCanvas } from './canvas/TopologyCanvas';
import { DetailsPanel } from './details/DetailsPanel';
import { CreateObject, type CreateKind } from './editing/CreateObject';
import { BindingDrawer } from './editing/BindingDrawer';
import type { TopologyStream } from './live/useTopologyStream';
import { runSimulation, type SimulationInput } from './simulator/simulation';
import { SimulatorPanel } from './simulator/SimulatorPanel';
import { TopologyToolbar } from './TopologyToolbar';
import { useGraphLayout } from './useGraphLayout';
import { useHighlight } from './useHighlight';
import { useTopologyKeys } from './useTopologyKeys';
import { useViewGraph, type FocusState } from './useViewGraph';
import { DEFAULT_FILTERS, edgeCounts, type ViewFilters } from './view-filters';

type Selection = { nodeId: string } | { edgeId: string } | null;
type SidePanel = 'details' | 'simulator' | null;

const REVEAL_ZOOM = 0.9;
const REVEAL_DURATION_MS = 300;
/** A created node is selected one frame after it appears, once React Flow knows its position. */
const REVEAL_DELAY_MS = 50;
const EMPTY_SIMULATION: SimulationInput = { exchangeId: '', routingKey: '', headers: '', cc: '' };

export function TopologyView({ connId, vhost, stream }: { connId: string; vhost: string | undefined; stream: TopologyStream }) {
  const { topology, store, problem } = stream;
  const caps = useCapabilities(connId);
  const access = useWriteAccess(connId);
  const flow = useReactFlow<GraphNode, GraphEdge>();

  const [filters, setFilters] = useLocalStorage<ViewFilters>('rabbit-ui.topology.filters.v2', DEFAULT_FILTERS);
  const [grouping, setGrouping] = useLocalStorage('rabbit-ui.topology.grouping', false);
  const [search, setSearch] = useState('');
  const [focus, setFocus] = useState<FocusState | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<Selection>(null);
  const [panel, setPanel] = useState<SidePanel>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [showFindings, setShowFindings] = useState(false);
  const [simulation, setSimulation] = useState<SimulationInput>(EMPTY_SIMULATION);
  const [editMode, setEditMode] = useState(false);
  const [creating, setCreating] = useState<CreateKind | null>(null);
  const [binding, setBinding] = useState<{ source: TopologyNode; target: TopologyNode } | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const editing = editMode && access.writable;
  const simulating = panel === 'simulator';

  const view = useViewGraph({ topology, filters, search, focus, grouping: grouping && !simulating, expanded });
  const selectedNodeId = selection && 'nodeId' in selection ? selection.nodeId : undefined;
  const selectedEdgeId = selection && 'edgeId' in selection ? selection.edgeId : undefined;
  const layout = useGraphLayout(view, `rabbit-ui.topology.positions.${connId}.${vhost}`, selectedNodeId);
  const route = useMemo(() => (simulating && view ? runSimulation(view, simulation) : undefined), [simulating, view, simulation]);
  const highlight = useHighlight(route, simulating ? null : hover, view);

  const edges = useMemo<GraphEdge[]>(
    () =>
      (view?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'topology',
        data: { edge: e },
        selected: e.id === selectedEdgeId,
        zIndex: highlight?.edges.has(e.id) ? 1 : 0,
      })),
    [view, selectedEdgeId, highlight],
  );

  // the visible set changes with focus, search and grouping: fit again once laid out
  const { fitNextLayout } = layout;
  useEffect(fitNextLayout, [focus, search, grouping, fitNextLayout]);

  const selectNode = useCallback(
    (id: string) => {
      if (!view?.nodes.some((n) => n.id === id)) {
        // hidden by focus, search or a collapsed group – reveal it
        setFocus(null);
        setSearch('');
        const group = grouping && topology ? suggestGroups(topology).find((g) => g.memberIds.includes(id)) : undefined;
        if (group) {
          setExpanded((current) => new Set([...current, group.id]));
        }
      }
      setSelection({ nodeId: id });
      setPanel('details');
      const node = flow.getNode(id);
      if (node) {
        const size = NODE_SIZE[node.data.node.kind];
        void flow.setCenter(node.position.x + size.width / 2, node.position.y + size.height / 2, {
          zoom: Math.max(flow.getZoom(), REVEAL_ZOOM),
          duration: REVEAL_DURATION_MS,
        });
      }
    },
    [topology, view, grouping, flow],
  );

  useEffect(() => {
    if (!revealId || !layout.nodes.some((n) => n.id === revealId)) {
      return;
    }
    const timer = setTimeout(() => {
      setRevealId(null);
      selectNode(revealId);
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [revealId, layout.nodes, selectNode]);

  const closePanel = useCallback(() => {
    setPanel(null);
    setSelection(null);
  }, []);
  const openSimulator = (exchangeId?: string) => {
    setPanel('simulator');
    if (exchangeId) {
      setSimulation((current) => ({ ...current, exchangeId }));
    }
  };
  useTopologyKeys(
    searchRef,
    useCallback(() => (panel ? closePanel() : setFocus(null)), [panel, closePanel]),
  );

  const warnings = topology?.warnings ?? [];
  const exchanges = (topology?.nodes ?? []).filter((n) => n.kind === 'exchange');

  return (
    <CanvasContext.Provider value={{ store, highlight, ratesAvailable: caps.data?.features.messageRates.status === 'available' }}>
      <div className={editing ? 'topo topo--edit' : 'topo'}>
        <TopologyToolbar
          state={{ search, filters, grouping, simulating, editing, canEdit: access.writable, findings: warnings.length, showFindings }}
          actions={{
            setSearch,
            setFilters,
            toggleGrouping: () => {
              setGrouping(!grouping);
              setExpanded(new Set());
            },
            toggleSimulator: () => (simulating ? setPanel(null) : openSimulator()),
            toggleEditing: () => setEditMode(!editMode),
            create: setCreating,
            toggleFindings: () => setShowFindings(!showFindings),
            resetLayout: layout.resetPositions,
          }}
          edgeCounts={edgeCounts(topology)}
          stream={stream}
          searchRef={searchRef}
        />

        <div className="topo__body">
          <TopologyCanvas
            view={view}
            nodes={layout.nodes}
            edges={edges}
            onNodesChange={layout.onNodesChange}
            editing={editing}
            handlers={{
              onSelectNode: (id) => {
                setSelection({ nodeId: id });
                setPanel('details');
              },
              onSelectEdge: (id) => {
                setSelection({ edgeId: id });
                setPanel('details');
              },
              onClearSelection: () => {
                setSelection(null);
                if (panel === 'details') {
                  setPanel(null);
                }
              },
              onHover: setHover,
              onExpandGroup: (id) => setExpanded((current) => new Set([...current, id])),
              onMoveNode: layout.savePosition,
              onBind: (source, target) => setBinding({ source, target }),
              onFit: layout.refit,
            }}
          >
            {editing && (
              <Panel position="top-center">
                <div className="topo__banner topo__banner--edit">
                  <Pencil /> Editing. Drag from an exchange to a queue or exchange to bind. Changes go straight to the broker.
                </div>
              </Panel>
            )}
            {focus && (
              <Panel position="top-center">
                <div className="topo__banner">
                  Showing {focus.depth} {focus.depth === 1 ? 'hop' : 'hops'} {focus.direction === 'both' ? 'around' : focus.direction} the selection
                  <button className="btn btn--ghost btn--sm" onClick={() => setFocus(null)}>
                    Show all
                  </button>
                </div>
              </Panel>
            )}
            {showFindings && warnings.length > 0 && (
              <Panel position="top-right">
                <FindingsPanel warnings={warnings} onSelectNode={selectNode} />
              </Panel>
            )}
          </TopologyCanvas>

          <CanvasOverlay
            stream={stream}
            view={view}
            layingOut={layout.layingOut}
            hasNodes={layout.nodes.length > 0}
            onClear={() => {
              setSearch('');
              setFocus(null);
            }}
          />

          {panel === 'details' && selection && topology && view && (
            <DetailsPanel
              access={access}
              connId={connId}
              topology={selectedNodeId && view.nodes.some((n) => n.id === selectedNodeId) ? view : topology}
              nodeId={selectedNodeId}
              edgeId={selectedEdgeId}
              store={store}
              focus={focus}
              onFocus={setFocus}
              onSelectNode={selectNode}
              onSimulate={openSimulator}
              onClose={closePanel}
            />
          )}
          {panel === 'simulator' && view && (
            <SimulatorPanel topology={view} input={simulation} onChange={setSimulation} result={route} onSelectNode={selectNode} onClose={() => setPanel(null)} />
          )}
          {creating && vhost && (
            <CreateObject
              kind={creating}
              connId={connId}
              vhost={vhost}
              exchangeTypes={caps.data?.exchangeTypes ?? []}
              exchanges={exchanges}
              onClose={() => setCreating(null)}
              onCreated={(id) => {
                setCreating(null);
                setRevealId(id);
              }}
            />
          )}
          {binding && <BindingDrawer connId={connId} source={binding.source} target={binding.target} onClose={() => setBinding(null)} />}
          {problem && topology && (
            <div className="topo__problem">
              <ProblemNotice title="Live updates failed. Showing the last known state." problem={problem} />
            </div>
          )}
        </div>
      </div>
    </CanvasContext.Provider>
  );
}
