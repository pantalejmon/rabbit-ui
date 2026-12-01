import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useSearchParams } from 'wouter';
import { AlertTriangle, FlaskConical, Group, LayoutGrid, Pencil, Plus, Search } from 'lucide-react';
import {
  applyViewFilter,
  collapseGroups,
  filterNodes,
  neighborhood,
  suggestGroups,
  exchangeId,
  queueId,
  type EdgeKind,
  type QueueKind,
  type Topology,
  type TopologyNode,
} from '@rabbit-ui/core';
import { usePoll } from '../../app/settings';
import { useCurrent } from '../../app/Shell';
import { api } from '../../lib/api';
import { useLocalStorage } from '../../lib/useLocalStorage';
import { Led, ProblemNotice } from '../../components/primitives';
import { CanvasContext, type Highlight } from './context';
import { DetailsPanel, EdgeGlyph, type FocusState } from './DetailsPanel';
import { edgeTypes, type GraphEdge } from './edges';
import { computeLayout, type Positions } from './layout';
import { NODE_SIZE, nodeTypes, type GraphNode } from './nodes';
import { runSimulation, SimulatorPanel, type SimulationInput } from './SimulatorPanel';
import { useTopologyStream, type TopologyStream } from './stream';
import { ZoomControls } from './ZoomControls';
import { BindingDialog, CreateExchangeDrawer, CreateQueueDrawer } from './EditDialogs';
import { useWriteAccess } from '../../lib/access';

interface Filters {
  hideDefaultExchange: boolean;
  hideUnusedBuiltins: boolean;
  hideExclusive: boolean;
  hideAutoDelete: boolean;
  /** Stored as "hidden" so edge kinds added later are visible by default. */
  hiddenEdgeKinds: EdgeKind[];
}

const EDGE_KINDS: EdgeKind[] = ['binding', 'dead-letter', 'alternate', 'shovel'];
const EDGE_LABEL: Record<EdgeKind, string> = {
  binding: 'bindings',
  'dead-letter': 'dlx',
  alternate: 'alt-exch.',
  shovel: 'shovels',
};

const DEFAULT_FILTERS: Filters = {
  hideDefaultExchange: true,
  hideUnusedBuiltins: true,
  hideExclusive: false,
  hideAutoDelete: false,
  hiddenEdgeKinds: [],
};

type Selection = { nodeId: string } | { edgeId: string } | null;
type PanelKind = 'details' | 'simulator' | null;

export function TopologyPage({ connId }: { connId: string }) {
  const { vhost } = useCurrent();
  const [, setSearch] = useSearchParams();
  const vhosts = useQuery({ queryKey: ['vhosts', connId], queryFn: () => api.vhosts(connId) });

  // The graph is per vhost: pick one when none is selected.
  useEffect(() => {
    if (vhost || !vhosts.data?.length) return;
    const preferred = vhosts.data.find((v) => v.name !== '/') ?? vhosts.data[0]!;
    setSearch(
      (p) => {
        p.set('vhost', preferred.name);
        return p;
      },
      { replace: true },
    );
  }, [vhost, vhosts.data, setSearch]);

  const poll = usePoll();
  const stream = useTopologyStream(connId, vhost, poll === false ? 0 : poll);

  return (
    <ReactFlowProvider>
      <TopologyView key={`${connId}\0${vhost}`} connId={connId} vhost={vhost} stream={stream} />
    </ReactFlowProvider>
  );
}

function TopologyView({
  connId,
  vhost,
  stream,
}: {
  connId: string;
  vhost: string | undefined;
  stream: TopologyStream;
}) {
  const { topology, store, problem } = stream;
  const caps = useQuery({
    queryKey: ['capabilities', connId],
    queryFn: () => api.capabilities(connId),
    retry: false,
  });
  const ratesAvailable = caps.data?.features.messageRates.status === 'available';
  const flow = useReactFlow<GraphNode, GraphEdge>();

  const [filters, setFilters] = useLocalStorage<Filters>(
    'rabbit-ui.topology.filters.v2',
    DEFAULT_FILTERS,
  );
  const [search, setSearchText] = useState('');
  const [focus, setFocus] = useState<FocusState | null>(null);
  const [grouping, setGrouping] = useLocalStorage('rabbit-ui.topology.grouping', false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<Selection>(null);
  const [panel, setPanel] = useState<PanelKind>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [showFindings, setShowFindings] = useState(false);
  const [sim, setSim] = useState<SimulationInput>({
    exchangeId: '',
    routingKey: '',
    headers: '',
    cc: '',
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const access = useWriteAccess(connId);
  const [editMode, setEditMode] = useState(false);
  const editing = editMode && access.writable;
  const [creating, setCreating] = useState<'exchange' | 'queue' | null>(null);
  const [pendingBinding, setPendingBinding] = useState<{
    source: TopologyNode;
    target: TopologyNode;
  } | null>(null);
  /** Node created in the UI – selected and centred once it shows up in the stream. */
  const [revealId, setRevealId] = useState<string | null>(null);
  const vhostsQ = useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => api.vhosts(connId),
    staleTime: 30_000,
  });
  const defaultQueueType = (vhostsQ.data?.find((v) => v.name === vhost)?.default_queue_type ??
    'classic') as QueueKind;

  // ------------------------------------------------------------- view graph

  const simulating = panel === 'simulator';
  const view = useMemo<Topology | undefined>(() => {
    if (!topology) return undefined;
    let t = applyViewFilter(topology, {
      ...filters,
      edgeKinds: EDGE_KINDS.filter((k) => !filters.hiddenEdgeKinds.includes(k)),
      search,
    });
    if (focus && t.nodes.some((n) => n.id === focus.nodeId)) {
      const keep = neighborhood(t, [focus.nodeId], focus.depth, focus.direction);
      t = filterNodes(t, (n) => keep.has(n.id));
    }
    if (grouping && !simulating) {
      const groups = suggestGroups(t).filter(
        (g) => !expanded.has(g.id) && !(focus && g.memberIds.includes(focus.nodeId)),
      );
      t = collapseGroups(t, groups);
    }
    return t;
  }, [topology, filters, search, focus, grouping, expanded, simulating]);

  // ----------------------------------------------------------------- layout

  const layoutKey = useMemo(
    () =>
      view
        ? JSON.stringify([
            view.nodes.map((n) => [n.id, n.kind]),
            view.edges.map((e) => [e.source, e.target]),
          ])
        : '',
    [view],
  );
  // Positions remember which structure they were computed for; a mismatch means "laying out".
  const [layout, setLayout] = useState<{ key: string; positions: Positions }>({
    key: '',
    positions: new Map(),
  });
  const positions = layout.positions;
  const layingOut = layout.key !== layoutKey;
  const [manual, setManual] = useLocalStorage<Record<string, { x: number; y: number }>>(
    `rabbit-ui.topology.positions.${connId}.${vhost}`,
    {},
  );
  const fitPending = useRef(true);

  useEffect(() => {
    if (!view) return;
    let cancelled = false;
    const key = layoutKey;
    computeLayout({
      // Exchanges first: ELK uses model order as a hint for the flow direction.
      nodes: [...view.nodes]
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'exchange' ? -1 : 1))
        .map((n) => ({ id: n.id, ...NODE_SIZE[n.kind] })),
      edges: view.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    })
      .then((p) => !cancelled && setLayout({ key, positions: p }))
      // Keep the old positions on failure, but stop showing "laying out".
      .catch(() => !cancelled && setLayout((l) => ({ key, positions: l.positions })));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- layoutKey captures the structure
  }, [layoutKey]);

  // ------------------------------------------------------------- highlight

  const simResult = useMemo(
    () => (simulating && view ? runSimulation(view, sim) : undefined),
    [simulating, view, sim],
  );

  const highlight = useMemo<Highlight | null>(() => {
    if (simResult) {
      return {
        nodes: new Set([...simResult.exchanges, ...simResult.queues]),
        edges: new Set(simResult.edgeIds),
      };
    }
    if (hover && view) {
      const edges = view.edges.filter((e) => e.source === hover || e.target === hover);
      return {
        nodes: new Set([hover, ...edges.flatMap((e) => [e.source, e.target])]),
        edges: new Set(edges.map((e) => e.id)),
      };
    }
    return null;
  }, [simResult, hover, view]);

  // ------------------------------------------------------- react flow model

  const selectedNodeId = selection && 'nodeId' in selection ? selection.nodeId : undefined;
  const selectedEdgeId = selection && 'edgeId' in selection ? selection.edgeId : undefined;

  const builtNodes = useMemo<GraphNode[]>(() => {
    if (!view) return [];
    return view.nodes
      .filter((n) => positions.has(n.id) || manual[n.id])
      .map((n) => ({
        id: n.id,
        type: n.kind,
        position: manual[n.id] ?? positions.get(n.id)!,
        data: { node: n },
        selected: n.id === selectedNodeId,
        width: NODE_SIZE[n.kind].width,
        height: NODE_SIZE[n.kind].height,
      }));
  }, [view, positions, manual, selectedNodeId]);

  const [nodes, setNodes, onNodesChange] = useNodesState<GraphNode>([]);
  useEffect(() => setNodes(builtNodes), [builtNodes, setNodes]);

  const edges = useMemo<GraphEdge[]>(
    () =>
      (view?.edges ?? []).map((e): GraphEdge => ({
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

  // Fit only once React Flow has measured the nodes – earlier calls see empty bounds.
  const initialized = useNodesInitialized();
  useEffect(() => {
    if (!initialized || layingOut || !fitPending.current || nodes.length === 0) return;
    fitPending.current = false;
    void flow.fitView({ padding: '40px', maxZoom: 1.1, minZoom: 0.15, duration: 0 });
  }, [initialized, layingOut, nodes, flow]);

  const refit = useCallback(() => {
    fitPending.current = true;
    void flow.fitView({ padding: '40px', maxZoom: 1.1, duration: 250 });
  }, [flow]);

  // Re-fit when the visible set changes because of focus / search.
  useEffect(() => {
    fitPending.current = true;
  }, [focus, search, grouping]);

  // ------------------------------------------------------------- selection

  const selectNode = useCallback(
    (id: string) => {
      if (!topology) return;
      const inView = view?.nodes.some((n) => n.id === id);
      if (!inView) {
        // Hidden by focus, search or a collapsed group – reveal it.
        if (focus) setFocus(null);
        if (search) setSearchText('');
        const g = grouping
          ? suggestGroups(topology).find((g) => g.memberIds.includes(id))
          : undefined;
        if (g) setExpanded((s) => new Set([...s, g.id]));
      }
      setSelection({ nodeId: id });
      setPanel('details');
      const node = flow.getNode(id);
      if (node) {
        const size = NODE_SIZE[(node.data.node as TopologyNode).kind];
        void flow.setCenter(node.position.x + size.width / 2, node.position.y + size.height / 2, {
          zoom: Math.max(flow.getZoom(), 0.9),
          duration: 300,
        });
      }
    },
    [topology, view, focus, search, grouping, flow],
  );

  useEffect(() => {
    if (!revealId || !nodes.some((n) => n.id === revealId)) return;
    const id = revealId;
    // Wait a frame so React Flow knows the node's position.
    const t = setTimeout(() => {
      setRevealId(null);
      selectNode(id);
    }, 50);
    return () => clearTimeout(t);
  }, [revealId, nodes, selectNode]);

  const openSimulator = useCallback((exchangeId?: string) => {
    setPanel('simulator');
    if (exchangeId) setSim((s) => ({ ...s, exchangeId }));
  }, []);

  // ------------------------------------------------------------- keyboard

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (typing) (e.target as HTMLElement).blur();
        else if (panel) {
          setPanel(null);
          setSelection(null);
        } else if (focus) setFocus(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [panel, focus]);

  const toggleKind = (k: EdgeKind) =>
    setFilters({
      ...filters,
      hiddenEdgeKinds: filters.hiddenEdgeKinds.includes(k)
        ? filters.hiddenEdgeKinds.filter((x) => x !== k)
        : [...filters.hiddenEdgeKinds, k],
    });

  const counts = useMemo(() => {
    const c: Record<EdgeKind, number> = { binding: 0, 'dead-letter': 0, alternate: 0, shovel: 0 };
    for (const e of topology?.edges ?? []) if (!e.implicit) c[e.kind]++;
    return c;
  }, [topology]);

  const warnings = topology?.warnings ?? [];
  const large = nodes.length > 300;

  return (
    <CanvasContext.Provider value={{ store, highlight, ratesAvailable }}>
      <div className={editing ? 'topo topo--edit' : 'topo'}>
        <div className="topo__toolbar" role="toolbar" aria-label="Topology tools">
          <div className="topo__search">
            <Search size={13} />
            <input
              ref={searchRef}
              className="input"
              value={search}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search · /regex/"
              aria-label="Search topology"
            />
            {!search && <kbd>/</kbd>}
          </div>
          <span className="sep" />
          {EDGE_KINDS.filter((k) => k !== 'shovel' || counts.shovel > 0).map((k) => (
            <button
              key={k}
              className="chip-toggle"
              aria-pressed={!filters.hiddenEdgeKinds.includes(k)}
              onClick={() => toggleKind(k)}
            >
              <EdgeGlyph kind={k} />
              {EDGE_LABEL[k]}
              <span className="faint">{counts[k]}</span>
            </button>
          ))}
          <span className="sep" />
          <button
            className="chip-toggle"
            aria-pressed={!filters.hideDefaultExchange}
            onClick={() =>
              setFilters({ ...filters, hideDefaultExchange: !filters.hideDefaultExchange })
            }
            title="Show the default exchange and its implicit binding to every queue"
          >
            default
          </button>
          <button
            className="chip-toggle"
            aria-pressed={!filters.hideUnusedBuiltins}
            onClick={() =>
              setFilters({ ...filters, hideUnusedBuiltins: !filters.hideUnusedBuiltins })
            }
            title="Show amq.* exchanges without bindings"
          >
            amq.*
          </button>
          <button
            className="chip-toggle"
            aria-pressed={!filters.hideExclusive}
            onClick={() => setFilters({ ...filters, hideExclusive: !filters.hideExclusive })}
            title="Show exclusive (connection-owned) queues"
          >
            exclusive
          </button>
          <span className="sep" />
          <button
            className="chip-toggle"
            aria-pressed={grouping}
            onClick={() => {
              setGrouping(!grouping);
              setExpanded(new Set());
            }}
            title="Collapse objects sharing a name prefix (orders.*)"
          >
            <Group size={12} /> group
          </button>
          <button
            className="chip-toggle"
            aria-pressed={simulating}
            onClick={() => (simulating ? setPanel(null) : openSimulator())}
          >
            <FlaskConical size={12} /> simulate
          </button>
          {access.writable && (
            <>
              <span className="sep" />
              <button
                className="chip-toggle chip-toggle--edit"
                aria-pressed={editing}
                onClick={() => setEditMode(!editMode)}
                title="Edit mode: drag from an exchange to a queue to bind; add exchanges and queues"
              >
                <Pencil size={12} /> edit
              </button>
              {editing && (
                <>
                  <button className="chip-toggle" onClick={() => setCreating('exchange')}>
                    <Plus size={12} /> exchange
                  </button>
                  <button className="chip-toggle" onClick={() => setCreating('queue')}>
                    <Plus size={12} /> queue
                  </button>
                </>
              )}
            </>
          )}
          <span style={{ flex: 1 }} />
          {warnings.length > 0 && (
            <button
              className="chip-toggle"
              aria-pressed={showFindings}
              onClick={() => setShowFindings(!showFindings)}
              style={{ color: 'var(--warn)' }}
            >
              <AlertTriangle size={12} /> {warnings.length} finding{warnings.length > 1 ? 's' : ''}
            </button>
          )}
          <button
            className="btn btn--ghost btn--icon btn--sm"
            onClick={() => {
              setManual({});
              refit();
            }}
            aria-label="Reset layout"
            title="Reset manual positions"
          >
            <LayoutGrid size={14} />
          </button>
          <span className="sep" />
          <SourceIndicator stream={stream} />
        </div>

        <div className="topo__body">
          <ReactFlow<GraphNode, GraphEdge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_e, n) => {
              setSelection({ nodeId: n.id });
              setPanel('details');
            }}
            onNodeDoubleClick={(_e, n) => {
              if ('group' in n.data.node) setExpanded((s) => new Set([...s, n.id]));
            }}
            onEdgeClick={(_e, e: Edge) => {
              setSelection({ edgeId: e.id });
              setPanel('details');
            }}
            onPaneClick={() => {
              setSelection(null);
              if (panel === 'details') setPanel(null);
            }}
            onNodeMouseEnter={(_e, n) => !simulating && setHover(n.id)}
            onNodeMouseLeave={() => setHover(null)}
            onNodeDragStop={(_e, n) => setManual({ ...manual, [n.id]: n.position })}
            nodesConnectable={editing}
            onConnect={(c) => {
              const source = view?.nodes.find((n) => n.id === c.source);
              const target = view?.nodes.find((n) => n.id === c.target);
              if (source && target) setPendingBinding({ source, target });
            }}
            isValidConnection={(c) => {
              const source = view?.nodes.find((n) => n.id === c.source);
              const target = view?.nodes.find((n) => n.id === c.target);
              return (
                !!source &&
                !!target &&
                source.id !== target.id &&
                source.kind === 'exchange' &&
                source.name !== '' &&
                !source.missing &&
                !('group' in source) &&
                (target.kind === 'queue' || target.kind === 'exchange') &&
                !target.missing &&
                !('group' in target)
              );
            }}
            elementsSelectable
            minZoom={0.05}
            maxZoom={2}
            onlyRenderVisibleElements={large}
          >
            <Background
              id="minor"
              variant={BackgroundVariant.Lines}
              gap={8}
              color="var(--bg-grid)"
            />
            <Background
              id="major"
              variant={BackgroundVariant.Lines}
              gap={40}
              color="var(--bg-grid)"
            />
            <Panel position="top-left">
              <ZoomControls onFit={refit} />
            </Panel>
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              nodeColor={(n) => {
                const kind = (n.data as GraphNode['data']).node.kind;
                return kind === 'exchange'
                  ? 'var(--accent)'
                  : kind === 'remote'
                    ? 'var(--info)'
                    : 'var(--text-3)';
              }}
              maskColor="color-mix(in srgb, var(--bg) 70%, transparent)"
              nodeBorderRadius={0}
              style={{ width: 160, height: 100 }}
            />
            <Panel position="bottom-left">
              <Legend />
            </Panel>
            {editing && (
              <Panel position="top-center">
                <div className="topo__banner topo__banner--edit">
                  <Pencil size={12} />
                  edit mode · drag from an exchange's right edge to a queue or exchange to bind ·
                  changes go straight to the broker
                </div>
              </Panel>
            )}
            {focus && (
              <Panel position="top-center">
                <div className="topo__banner">
                  <Led tone="accent" />
                  focus · {focus.depth} hop{focus.depth > 1 ? 's' : ''} {focus.direction}
                  <button className="btn btn--ghost btn--sm" onClick={() => setFocus(null)}>
                    clear (esc)
                  </button>
                </div>
              </Panel>
            )}
            {showFindings && warnings.length > 0 && (
              <Panel position="top-right">
                <div className="topo__legend" style={{ maxWidth: 380 }}>
                  {warnings.map((w, i) => (
                    <div
                      key={i}
                      style={{ alignItems: 'flex-start', cursor: 'pointer' }}
                      onClick={() => w.nodeIds[0] && selectNode(w.nodeIds[0])}
                    >
                      <Led tone={w.code === 'missing-target' ? 'err' : 'warn'} />
                      <span style={{ fontFamily: 'var(--font-sans)' }}>{w.message}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </ReactFlow>

          <Overlay
            stream={stream}
            view={view}
            layingOut={layingOut}
            hasNodes={nodes.length > 0}
            onClear={() => {
              setSearchText('');
              setFocus(null);
            }}
          />

          {panel === 'details' && selection && topology && view && (
            <DetailsPanel
              access={access}
              connId={connId}
              topology={
                view.nodes.some((n) => 'nodeId' in selection && n.id === selection.nodeId)
                  ? view
                  : topology
              }
              nodeId={selectedNodeId}
              edgeId={selectedEdgeId}
              store={store}
              focus={focus}
              onFocus={setFocus}
              onSelectNode={selectNode}
              onSimulate={(id) => openSimulator(id)}
              onClose={() => {
                setPanel(null);
                setSelection(null);
              }}
            />
          )}
          {creating === 'exchange' && vhost && (
            <CreateExchangeDrawer
              connId={connId}
              vhost={vhost}
              exchangeTypes={caps.data?.exchangeTypes ?? []}
              exchanges={(topology?.nodes ?? []).filter((n) => n.kind === 'exchange')}
              onClose={() => setCreating(null)}
              onCreated={(name) => {
                setCreating(null);
                setRevealId(exchangeId(vhost, name));
              }}
            />
          )}
          {creating === 'queue' && vhost && (
            <CreateQueueDrawer
              connId={connId}
              vhost={vhost}
              defaultType={
                defaultQueueType === 'quorum' || defaultQueueType === 'stream'
                  ? defaultQueueType
                  : 'classic'
              }
              exchanges={(topology?.nodes ?? []).filter((n) => n.kind === 'exchange')}
              onClose={() => setCreating(null)}
              onCreated={(name) => {
                setCreating(null);
                setRevealId(queueId(vhost, name));
              }}
            />
          )}
          {pendingBinding && (
            <BindingDialog
              connId={connId}
              source={pendingBinding.source}
              target={pendingBinding.target}
              onClose={() => setPendingBinding(null)}
              onCreated={() => setPendingBinding(null)}
            />
          )}
          {panel === 'simulator' && view && (
            <SimulatorPanel
              topology={view}
              input={sim}
              onChange={setSim}
              result={simResult}
              onSelectNode={selectNode}
              onClose={() => setPanel(null)}
            />
          )}
          {problem && topology && (
            <div
              style={{
                position: 'absolute',
                left: 12,
                right: 12,
                bottom: 12,
                maxWidth: 640,
                margin: '0 auto',
              }}
            >
              <ProblemNotice
                title="Live updates failed – showing the last known state"
                problem={problem}
              />
            </div>
          )}
        </div>
      </div>
    </CanvasContext.Provider>
  );
}

function SourceIndicator({ stream }: { stream: TopologyStream }) {
  const { status, source } = stream;
  const tone =
    status === 'live' ? 'ok' : status === 'error' ? 'err' : status === 'paused' ? 'off' : 'warn';
  const text =
    status === 'paused'
      ? 'paused'
      : source
        ? `${source.mode === 'events' ? 'events' : 'polling'} · ${source.intervalMs / 1000}s`
        : status;
  return (
    <span
      className="topo__source"
      title={
        source?.mode === 'events'
          ? 'Structure changes arrive live from rabbitmq_event_exchange; stats are polled.'
          : (source?.note ?? 'Updates are polled')
      }
    >
      <Led tone={tone} pulse={status === 'connecting'} />
      {text}
    </span>
  );
}

function Legend() {
  return (
    <div className="topo__legend topo__legend--row" aria-label="Legend">
      <div>
        <svg width="18" height="10">
          <rect x="0" y="1" width="3" height="8" fill="var(--accent)" />
          <rect
            x="3"
            y="1"
            width="12"
            height="8"
            fill="var(--surface-2)"
            stroke="var(--line-strong)"
          />
        </svg>
        exchange
      </div>
      <div>
        <svg width="18" height="10">
          <rect x="0" y="1" width="3" height="8" fill="var(--text-2)" />
          <rect
            x="3"
            y="1"
            width="12"
            height="8"
            fill="var(--surface-2)"
            stroke="var(--line-strong)"
          />
        </svg>
        queue
        <svg width="10" height="10" style={{ marginLeft: 6 }}>
          <path d="M1.5 0V3M1.5 5V8" stroke="var(--warn)" strokeWidth="3" />
        </svg>
        <span className="faint">no consumer</span>
      </div>
      <div>
        <EdgeGlyph kind="binding" /> binding
      </div>
      <div>
        <EdgeGlyph kind="dead-letter" /> dead-letter
      </div>
      <div>
        <EdgeGlyph kind="alternate" /> alternate exchange
      </div>
      <div>
        <EdgeGlyph kind="shovel" /> shovel
      </div>
    </div>
  );
}

function Overlay({
  stream,
  view,
  layingOut,
  hasNodes,
  onClear,
}: {
  stream: TopologyStream;
  view: Topology | undefined;
  layingOut: boolean;
  hasNodes: boolean;
  onClear: () => void;
}) {
  if (!stream.topology && stream.problem) {
    return (
      <div className="topo__empty">
        <div>
          <ProblemNotice title="Cannot load topology" problem={stream.problem} />
        </div>
      </div>
    );
  }
  if (!stream.topology || (layingOut && !hasNodes)) {
    return (
      <div className="topo__empty">
        <div className="label">
          <Led tone="accent" pulse /> {stream.topology ? 'computing layout…' : 'loading topology…'}
        </div>
      </div>
    );
  }
  if (stream.topology.nodes.length === 0) {
    return (
      <div className="topo__empty">
        <div>
          <span className="label">empty vhost</span>
          <p className="muted">This virtual host has no exchanges or queues the user can see.</p>
        </div>
      </div>
    );
  }
  if (view && view.nodes.length === 0) {
    return (
      <div className="topo__empty">
        <div>
          <span className="label">nothing matches</span>
          <button className="btn btn--sm" onClick={onClear}>
            Clear search & focus
          </button>
        </div>
      </div>
    );
  }
  return null;
}
