import type { CSSProperties, ReactNode } from 'react';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { canBind } from './connection-rules';
import { edgeTypes, type GraphEdge } from './edges';
import { Legend } from './Legend';
import { nodeColorToken, type GraphNode } from './node-model';
import { nodeTypes } from './node-types';
import { ZoomControls } from './ZoomControls';

/** Above this many nodes only the visible part of the graph is rendered. */
const LARGE_GRAPH_NODES = 300;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 2;
const DOT_GAP_PX = 20;
const MINIMAP_SIZE = { width: 160, height: 100 };

export interface CanvasHandlers {
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
  onClearSelection: () => void;
  onHover: (id: string | null) => void;
  onExpandGroup: (id: string) => void;
  onMoveNode: (id: string, position: { x: number; y: number }) => void;
  onBind: (source: TopologyNode, target: TopologyNode) => void;
  onFit: () => void;
}

/** The graph node under the pointer where a drag ended, if any. */
function nodeIdAt(event: MouseEvent | TouchEvent): string | null {
  const point = 'changedTouches' in event ? event.changedTouches[0] : event;
  if (!point) {
    return null;
  }
  const element = document.elementFromPoint(point.clientX, point.clientY);
  return element?.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? null;
}

/** The React Flow canvas with zoom, minimap and legend; overlays come in as children. */
export function TopologyCanvas({
  view,
  nodes,
  edges,
  onNodesChange,
  editing,
  handlers,
  legend = <Legend />,
  labelMaxPx,
  children,
}: {
  view: Topology | undefined;
  nodes: GraphNode[];
  edges: GraphEdge[];
  onNodesChange: OnNodesChange<GraphNode>;
  editing: boolean;
  handlers: CanvasHandlers;
  /** Replaces the topology legend, e.g. with what the Compare page's colours mean. */
  legend?: ReactNode;
  /** The widest an edge label may be in the gap between layers. */
  labelMaxPx?: number | undefined;
  children?: ReactNode;
}) {
  const find = (id: string | null) => view?.nodes.find((node) => node.id === id);
  return (
    <ReactFlow<GraphNode, GraphEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={(_e, graphNode) => handlers.onSelectNode(graphNode.id)}
      onNodeDoubleClick={(_e, graphNode) => {
        if (isCollapsed(graphNode.data.node)) {
          handlers.onExpandGroup(graphNode.id);
        }
      }}
      onEdgeClick={(_e, edge) => handlers.onSelectEdge(edge.id)}
      onPaneClick={handlers.onClearSelection}
      // React Flow makes nodes focusable; Enter or Space opens one like a click does
      onKeyDown={(event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node')?.dataset
          .id;
        if (id && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          handlers.onSelectNode(id);
        }
      }}
      onNodeMouseEnter={(_e, graphNode) => handlers.onHover(graphNode.id)}
      onNodeMouseLeave={() => handlers.onHover(null)}
      onNodeDragStop={(_e, graphNode) => handlers.onMoveNode(graphNode.id, graphNode.position)}
      nodesConnectable={editing}
      onConnect={(connection) => {
        const source = find(connection.source);
        const target = find(connection.target);
        if (source && target) {
          handlers.onBind(source, target);
        }
      }}
      onConnectEnd={(event, state) => {
        // dropped on a card rather than on its handle: bind to that card
        if (state.isValid || !state.fromNode) {
          return;
        }
        const source = find(state.fromNode.id);
        const target = find(nodeIdAt(event));
        if (source && target && canBind(source, target)) {
          handlers.onBind(source, target);
        }
      }}
      isValidConnection={(connection) => canBind(find(connection.source), find(connection.target))}
      elementsSelectable
      // a raised selected edge would cover the labels, which share one layer under all edges
      elevateEdgesOnSelect={false}
      minZoom={MIN_ZOOM}
      maxZoom={MAX_ZOOM}
      onlyRenderVisibleElements={nodes.length > LARGE_GRAPH_NODES}
      style={
        labelMaxPx === undefined
          ? undefined
          : ({ '--edge-label-max': `${labelMaxPx}px` } as CSSProperties)
      }
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={DOT_GAP_PX}
        size={1.2}
        color="var(--canvas-dot)"
      />
      <Panel position="top-left">
        <ZoomControls onFit={handlers.onFit} />
      </Panel>
      <MiniMap
        position="bottom-right"
        pannable
        zoomable
        nodeColor={(node) => `var(${nodeColorToken((node.data as GraphNode['data']).node)})`}
        maskColor="color-mix(in srgb, var(--bg) 70%, transparent)"
        nodeBorderRadius={2}
        style={MINIMAP_SIZE}
        ariaLabel="Overview map"
      />
      <Panel position="bottom-left">{legend}</Panel>
      {children}
    </ReactFlow>
  );
}
