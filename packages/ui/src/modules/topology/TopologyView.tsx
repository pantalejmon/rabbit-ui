import { useAccess } from '@platform/connections/useAccess';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { useManagedObjects } from '@platform/connections/useManagedObjects';
import { useSettings } from '@platform/shell/useSettings';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { neighborhoodSizes, readableDepth } from '@rabbit-ui/core/topology/graph.logic';
import { suggestGroups } from '@rabbit-ui/core/topology/grouping.logic';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { Panel } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasBanners } from './canvas/CanvasBanners';
import { CanvasOverlay } from './canvas/CanvasOverlay';
import type { GraphEdge } from './canvas/edges.dto';
import { FindingsPanel } from './canvas/FindingsPanel';
import { Legend } from './canvas/Legend';
import { TopologyCanvas } from './canvas/TopologyCanvas';
import { CanvasContext } from './canvas/useCanvas';
import { DetailsPanel } from './details/DetailsPanel';
import type { EditedBinding } from './editing/binding-drawer.dto';
import type { BindingEnd } from './editing/binding-picker.dto';
import { BindingDrawer } from './editing/BindingDrawer';
import { BindingPicker } from './editing/BindingPicker';
import type { CreateKind } from './editing/create-object.dto';
import { CreateObject } from './editing/CreateObject';
import { EditExchangeDrawer } from './editing/EditExchangeDrawer';
import { EditQueueDrawer } from './editing/EditQueueDrawer';
import { ExportMenu } from './export/ExportMenu';
import type { TopologyStream } from './live/topology-stream.dto';
import { useClientLayer } from './live/useClientLayer';
import { runSimulation } from './simulator/simulation.logic';
import type { SimulationInput } from './simulator/simulation.dto';
import { SimulatorPanel } from './simulator/SimulatorPanel';
import { TopologyToolbar } from './TopologyToolbar';
import { useFocusParam } from './useFocusParam';
import { useGraphLayout } from './useGraphLayout';
import { useHighlight } from './useHighlight';
import { useReveal } from './useReveal';
import { useSelection } from './useSelection';
import { useTopologyKeys } from './useTopologyKeys';
import { useViewGraph } from './useViewGraph';
import { DEFAULT_FILTERS, edgeCounts } from './view-filters.logic';
import type { ViewFilters } from './view-filters.dto';
import type { FocusState } from './view-graph.dto';
import type { JSX } from 'react';

const EMPTY_SIMULATION: SimulationInput = { exchangeId: '', routingKey: '', headers: '', cc: '' };

/** Above this many objects the graph starts grouped by name prefix until the viewer chooses. */
const LARGE_GRAPH_GROUPING_NODES = 1500;
/** The focus offers 1 to 3 hops (`details/FocusControls.tsx`). */
const MAX_FOCUS_DEPTH = 3;

export function TopologyView({
  connId,
  vhost,
  stream,
}: {
  connId: string;
  vhost: string | undefined;
  stream: TopologyStream;
}): JSX.Element {
  const { store, problem } = stream;
  const caps = useCapabilities(connId);
  const access = useAccess(connId);
  const managed = useManagedObjects(connId);
  // Edit mode creates exchanges, queues and bindings – all editor actions.
  const canEdit = access.write('queue.create').writable;

  const [filters, setFilters] = useLocalStorage<ViewFilters>(
    'rabbit-ui.topology.filters.v2',
    DEFAULT_FILTERS,
  );
  // null until the viewer chooses: then large graphs start grouped (docs/topology.md#layout)
  const [groupingChoice, setGrouping] = useLocalStorage<boolean | null>(
    'rabbit-ui.topology.grouping',
    null,
  );
  const [search, setSearch] = useState('');
  const [focus, setFocus] = useState<FocusState | null>(null);
  const { focusDepth } = useSettings();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [hover, setHover] = useState<string | null>(null);
  const [showFindings, setShowFindings] = useState(false);
  const [simulation, setSimulation] = useState<SimulationInput>(EMPTY_SIMULATION);
  const [editMode, setEditMode] = useState(false);
  const [creating, setCreating] = useState<CreateKind | null>(null);
  const [editingNode, setEditingNode] = useState<{
    node: TopologyNode;
    managedBy: ManagedObject | undefined;
  } | null>(null);
  const [binding, setBinding] = useState<{
    source: TopologyNode;
    target: TopologyNode;
    existing?: EditedBinding;
  } | null>(null);
  const [bindingPick, setBindingPick] = useState<{ fixed: TopologyNode; end: BindingEnd } | null>(
    null,
  );
  const showClients = filters.showClients ?? false;
  const clients = useClientLayer(connId, vhost, stream.topology, showClients);
  const topology = clients.topology;
  const nodeCount = topology?.nodes.length ?? 0;
  const autoGrouped = groupingChoice === null && nodeCount > LARGE_GRAPH_GROUPING_NODES;
  const grouping = groupingChoice ?? autoGrouped;
  const searchRef = useRef<HTMLInputElement>(null);
  const editing = editMode && canEdit;
  const { selectedNodeId, selectedEdgeId, panel, setPanel, select, clearSelection, closePanel } =
    useSelection();
  const simulating = panel === 'simulator';

  const view = useViewGraph({
    topology,
    filters,
    search,
    focus,
    grouping: grouping && !simulating,
    expanded,
  });
  const expandGroup = useCallback(
    (id: string) => setExpanded((current) => new Set([...current, id])),
    [],
  );
  const revealHidden = useCallback(
    (nodeId: string) => {
      setFocus(null);
      setSearch('');
      const group =
        grouping && topology
          ? suggestGroups(topology).find((nodeGroup) => nodeGroup.memberIds.includes(nodeId))
          : undefined;
      if (group) {
        expandGroup(group.id);
      }
    },
    [grouping, topology, expandGroup],
  );
  const layout = useGraphLayout(
    view,
    `rabbit-ui.topology.positions.${connId}.${vhost}`,
    selectedNodeId,
  );
  const { revealNode, revealWhenDrawn } = useReveal({
    view,
    layoutNodes: layout.nodes,
    revealHidden,
    select,
  });
  const route = useMemo(
    () => (simulating && view ? runSimulation(view, simulation) : undefined),
    [simulating, view, simulation],
  );
  const highlight = useHighlight(route, simulating ? null : hover, view);

  const edges = useMemo<GraphEdge[]>(() => {
    const all = (view?.edges ?? []).map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: 'topology' as const,
      data: { edge: edge },
      selected: edge.id === selectedEdgeId,
    }));
    // Highlighted edges are drawn last, over the others. Not with a zIndex: that would put them
    // in a layer above the edge labels, and the line would cross out the routing key.
    const lit = (graphEdge: GraphEdge) => highlight?.edges.has(graphEdge.id) === true;
    return [...all.filter((edge) => !lit(edge)), ...all.filter(lit)];
  }, [view, selectedEdgeId, highlight]);
  const edgeKinds = useMemo(() => new Set((view?.edges ?? []).map((edge) => edge.kind)), [view]);

  // the visible set changes with focus, search, grouping and clients: fit again once laid out
  // (clients count once they have loaded – the toggle alone changes nothing yet)
  const { fitNextLayout } = layout;
  const clientsDrawn = clients.layer !== undefined;
  useEffect(fitNextLayout, [focus, search, grouping, clientsDrawn, fitNextLayout]);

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

  useFocusParam(
    topology,
    focus ?? undefined,
    useCallback(
      (nodeId: string, hops: number | undefined) => {
        setSearch('');
        // the link's depth, else the deepest readable focus up to the preferred one
        const sizes = topology ? neighborhoodSizes(topology, nodeId, focusDepth) : [];
        const depth =
          hops === undefined ? readableDepth(sizes, focusDepth) : Math.min(hops, MAX_FOCUS_DEPTH);
        setFocus({ nodeId, depth, direction: 'both' });
        select({ nodeId });
      },
      [select, focusDepth, topology],
    ),
    useCallback(() => setFocus(null), []),
  );

  const focusSizes = useMemo(
    () =>
      selectedNodeId && topology
        ? neighborhoodSizes(topology, selectedNodeId, MAX_FOCUS_DEPTH, focus?.direction ?? 'both')
        : undefined,
    [selectedNodeId, topology, focus?.direction],
  );
  const warnings = topology?.warnings ?? [];
  const exchanges = (topology?.nodes ?? []).filter((node) => node.kind === 'exchange');

  return (
    <CanvasContext.Provider
      value={{
        store,
        highlight,
        managed,
        onSelectEdge: (edgeId) => select({ edgeId }),
        ratesAvailable:
          stream.source?.rates === 'prometheus' ||
          caps.data?.features.messageRates.status === 'available',
      }}
    >
      <div className={editing ? 'topo topo--edit' : 'topo'}>
        <TopologyToolbar
          state={{
            search,
            filters,
            grouping,
            simulating,
            editing,
            canEdit,
            findings: warnings.length,
            showFindings,
          }}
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
          exportMenu={
            vhost && (
              <ExportMenu
                connId={connId}
                vhost={vhost}
                nodes={layout.nodes}
                edges={view?.edges ?? []}
                store={store}
              />
            )
          }
        />

        <div className="topo__body">
          <TopologyCanvas
            view={view}
            nodes={layout.nodes}
            labelMaxPx={layout.labelMaxPx}
            edges={edges}
            onNodesChange={layout.onNodesChange}
            editing={editing}
            legend={<Legend clients={showClients} kinds={edgeKinds} />}
            handlers={{
              onSelectNode: (nodeId) => select({ nodeId }),
              onSelectEdge: (edgeId) => select({ edgeId }),
              onClearSelection: clearSelection,
              onHover: setHover,
              onExpandGroup: expandGroup,
              onMoveNode: layout.savePosition,
              onBind: (source, target) => setBinding({ source, target }),
              onFit: layout.refit,
            }}
          >
            <CanvasBanners
              editing={editing}
              focus={focus}
              autoGrouped={autoGrouped && !focus ? nodeCount : undefined}
              onShowAllObjects={() => setGrouping(false)}
              onShowAll={() => setFocus(null)}
              clients={clients.layer}
              clientsProblem={clients.problem}
              onUndoReset={layout.undoReset}
            />
            {showFindings && warnings.length > 0 && (
              <Panel position="top-right">
                <FindingsPanel warnings={warnings} onSelectNode={revealNode} />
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

          {panel === 'details' && (selectedNodeId ?? selectedEdgeId) && topology && view && (
            <DetailsPanel
              access={access}
              connId={connId}
              topology={
                selectedNodeId && view.nodes.some((node) => node.id === selectedNodeId)
                  ? view
                  : topology
              }
              nodeId={selectedNodeId}
              edgeId={selectedEdgeId}
              store={store}
              focus={focus}
              onFocus={setFocus}
              onSelectNode={revealNode}
              onSimulate={openSimulator}
              onClose={closePanel}
              onEditBinding={(source, target, existing) => setBinding({ source, target, existing })}
              onEditNode={(node, managedBy) => setEditingNode({ node, managedBy })}
              onAddBinding={(fixed, end) => setBindingPick({ fixed, end })}
              focusSizes={focusSizes}
              editing={editing}
              onStartEditing={canEdit && !editing ? () => setEditMode(true) : undefined}
            />
          )}
          {panel === 'simulator' && view && (
            <SimulatorPanel
              topology={view}
              input={simulation}
              onChange={setSimulation}
              result={route}
              onSelectNode={revealNode}
              onClose={() => setPanel(null)}
            />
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
                revealWhenDrawn(id);
              }}
            />
          )}
          {editingNode?.node.kind === 'queue' && topology && (
            <EditQueueDrawer
              connId={connId}
              node={editingNode.node}
              topology={topology}
              store={store}
              environment={access.write('queue.delete').environment}
              managedBy={editingNode.managedBy}
              onClose={() => setEditingNode(null)}
            />
          )}
          {editingNode?.node.kind === 'exchange' && topology && (
            <EditExchangeDrawer
              connId={connId}
              node={editingNode.node}
              topology={topology}
              exchangeTypes={caps.data?.exchangeTypes ?? []}
              environment={access.write('exchange.delete').environment}
              managedBy={editingNode.managedBy}
              onClose={() => setEditingNode(null)}
            />
          )}
          {bindingPick && topology && (
            <BindingPicker
              topology={topology}
              fixed={bindingPick.fixed}
              end={bindingPick.end}
              onPick={(source, target) => {
                setBindingPick(null);
                setBinding({ source, target });
              }}
              onClose={() => setBindingPick(null)}
            />
          )}
          {binding && (
            <BindingDrawer
              connId={connId}
              source={binding.source}
              target={binding.target}
              existing={binding.existing}
              onClose={() => setBinding(null)}
            />
          )}
          {problem && topology && (
            <div className="topo__problem">
              <ProblemNotice
                title="Live updates failed. Showing the last known state."
                problem={problem}
              />
            </div>
          )}
        </div>
      </div>
    </CanvasContext.Provider>
  );
}
