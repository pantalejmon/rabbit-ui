import { displayName, type Topology, type TopologyEdge } from '@rabbit-ui/core/topology/model';
import type { Access } from '@platform/connections/useWriteAccess';
import { Badge, type BadgeTone } from '@platform/ui/Badge';
import { DangerZone } from '../editing/DangerZone';
import type { StatsStore } from '../live/stats-store';
import type { FocusState } from '../useViewGraph';
import { EdgeDetails, endpointName } from './EdgeDetails';
import { NodeDetails } from './NodeDetails';
import { SidePanel } from './SidePanel';

const EDGE_TONE: Record<TopologyEdge['kind'], BadgeTone | undefined> = {
  binding: undefined,
  'dead-letter': 'err',
  alternate: 'warn',
  shovel: 'info',
  federation: 'info',
};
const EDGE_LABEL: Record<TopologyEdge['kind'], string> = {
  binding: 'Binding',
  'dead-letter': 'Dead-letter',
  alternate: 'Alternate exchange',
  shovel: 'Shovel',
  federation: 'Federation link',
};
const KIND_LABEL = { exchange: 'Exchange', queue: 'Queue', remote: 'Remote' } as const;

export function DetailsPanel({
  connId,
  topology,
  nodeId,
  edgeId,
  store,
  focus,
  onFocus,
  onSelectNode,
  onSimulate,
  onClose,
  access,
}: {
  access: Access;
  connId: string;
  topology: Topology;
  nodeId: string | undefined;
  edgeId: string | undefined;
  store: StatsStore;
  focus: FocusState | null;
  onFocus: (focus: FocusState | null) => void;
  onSelectNode: (id: string) => void;
  onSimulate: (exchangeId: string) => void;
  onClose: () => void;
}) {
  const byId = new Map(topology.nodes.map((n) => [n.id, n]));
  const node = nodeId ? byId.get(nodeId) : undefined;
  const edge = edgeId ? topology.edges.find((e) => e.id === edgeId) : undefined;
  const source = edge && byId.get(edge.source);
  const target = edge && byId.get(edge.target);

  const header = node ? (
    <>
      <span className="badge-row">
        <Badge tone={node.kind === 'exchange' ? 'accent' : undefined}>
          {KIND_LABEL[node.kind]}
        </Badge>
        <Badge>{node.type}</Badge>
        {node.missing && <Badge tone="err">Missing</Badge>}
      </span>
      <h2 className="mono">{displayName(node)}</h2>
      <span className="text-3 small">Virtual host {node.vhost}</span>
    </>
  ) : edge && source && target ? (
    <>
      <span className="badge-row">
        <Badge tone={EDGE_TONE[edge.kind]}>{EDGE_LABEL[edge.kind]}</Badge>
      </span>
      <h2 className="topo__panel-route">
        <span className="mono">{endpointName(source)}</span> to{' '}
        <span className="mono">{endpointName(target)}</span>
      </h2>
    </>
  ) : (
    <h2>Not found</h2>
  );

  return (
    <SidePanel label="Details" header={header} onClose={onClose}>
      {node && (
        <NodeDetails
          connId={connId}
          node={node}
          topology={topology}
          byId={byId}
          store={store}
          focus={focus}
          onFocus={onFocus}
          onSelectNode={onSelectNode}
          onSimulate={onSimulate}
        />
      )}
      {edge && source && target && (
        <EdgeDetails
          connId={connId}
          edge={edge}
          source={source}
          target={target}
          onSelectNode={onSelectNode}
        />
      )}
      <DangerZone
        connId={connId}
        environment={access.write('queue.purge').environment}
        node={node}
        edge={edge}
        byId={byId}
        allowed={(action) => access.write(action).writable}
        onDone={onClose}
      />
    </SidePanel>
  );
}
