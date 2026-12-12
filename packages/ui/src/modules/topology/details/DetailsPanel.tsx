import { Pencil } from 'lucide-react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { Topology, TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import { bindingKey, managedKey } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { ManagedNotice } from '@platform/connections/ManagedByKubernetes';
import { useManagedObjects } from '@platform/connections/useManagedObjects';
import { canEndBinding, canStartBinding } from '../canvas/connection-rules.logic';
import { Badge } from '@platform/ui/Badge';
import { DangerZone } from '../editing/DangerZone';
import type { StatsStore } from '../live/stats.store';
import { EdgeDetails, endpointName } from './EdgeDetails';
import { NodeDetails } from './NodeDetails';
import { focusHref } from '../useFocusParam';
import { CopyLinkButton } from './CopyLinkButton';
import { SidePanel } from './SidePanel';
import type { Access } from '@platform/connections/write-access.dto';
import type { BadgeTone } from '@platform/ui/badge.dto';
import type { BindingEnd } from '../editing/binding-picker.dto';
import type { EditedBinding } from '../editing/binding-drawer.dto';
import type { FocusState } from '../view-graph.dto';
import type { JSX } from 'react';

const EDGE_TONE: Record<TopologyEdge['kind'], BadgeTone | undefined> = {
  binding: undefined,
  'dead-letter': 'err',
  alternate: 'warn',
  shovel: 'info',
  federation: 'info',
  publish: undefined,
  consume: undefined,
};
const EDGE_LABEL: Record<TopologyEdge['kind'], string> = {
  binding: 'Binding',
  'dead-letter': 'Dead-letter',
  alternate: 'Alternate exchange',
  shovel: 'Shovel',
  federation: 'Federation link',
  publish: 'Publishes',
  consume: 'Consumes',
};
const KIND_LABEL = {
  exchange: 'Exchange',
  queue: 'Queue',
  remote: 'Remote',
  client: 'Client',
} as const;

const QUEUE_EDIT_ACTIONS = [
  'queue.create',
  'queue.delete',
  'binding.create',
  'binding.delete',
  'message.move',
] as const;
const EXCHANGE_EDIT_ACTIONS = ['exchange.create', 'exchange.delete', 'binding.create'] as const;

/** Whether the node can be edited at all (docs/editing.md#editing-queues-and-exchanges). */
function nodeEditable(node: TopologyNode, access: Access): boolean {
  if (node.missing || node.builtin || isCollapsed(node)) {
    return false;
  }
  const actions =
    node.kind === 'queue'
      ? QUEUE_EDIT_ACTIONS
      : node.kind === 'exchange'
        ? EXCHANGE_EDIT_ACTIONS
        : [];
  return actions.length > 0 && actions.every((action) => access.write(action).writable);
}

/** Why an editable kind of node cannot be edited, if it cannot. */
function nodeEditRefusal(node: TopologyNode): string | undefined {
  if (node.exclusive) {
    return 'An exclusive queue belongs to its connection and cannot be declared again.';
  }
  return node.type === 'stream' && node.kind === 'queue'
    ? 'A stream keeps its messages; they cannot be moved to a new queue.'
    : undefined;
}

/** The Kubernetes resource declaring the selected node or binding, if any. */
function managedBy(
  managed: ReadonlyMap<string, ManagedObject>,
  node: TopologyNode | undefined,
  edge: TopologyEdge | undefined,
  source: TopologyNode | undefined,
  target: TopologyNode | undefined,
): ManagedObject | undefined {
  if (node) {
    return node.kind === 'exchange' || node.kind === 'queue'
      ? managed.get(managedKey(node.kind, node.vhost, node.name))
      : undefined;
  }
  if (
    edge?.kind !== 'binding' ||
    !source ||
    !target ||
    (target.kind !== 'queue' && target.kind !== 'exchange')
  ) {
    return undefined;
  }
  return managed.get(
    bindingKey(source.vhost, source.name, target.kind, target.name, edge.routingKey ?? ''),
  );
}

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
  onEditBinding,
  onEditNode,
  onAddBinding,
  focusSizes,
  editing,
  onStartEditing,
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
  onEditBinding: (source: TopologyNode, target: TopologyNode, binding: EditedBinding) => void;
  onEditNode: (node: TopologyNode, managedBy: ManagedObject | undefined) => void;
  onAddBinding: (fixed: TopologyNode, end: BindingEnd) => void;
  /** Objects a focus of 1–3 hops around the selected node shows, on the whole graph. */
  focusSizes?: readonly number[] | undefined;
  /** Changing, binding, purging and deleting are offered in edit mode only (docs/editing.md). */
  editing: boolean;
  /** Turns edit mode on – set when the user may edit and it is off. */
  onStartEditing?: (() => void) | undefined;
}): JSX.Element {
  const byId = new Map(topology.nodes.map((node) => [node.id, node]));
  const node = nodeId ? byId.get(nodeId) : undefined;
  const edge = edgeId ? topology.edges.find((edge) => edge.id === edgeId) : undefined;
  const source = edge && byId.get(edge.source);
  const target = edge && byId.get(edge.target);
  const declaredBy = managedBy(useManagedObjects(connId), node, edge, source, target);
  // editing replaces the binding: it takes the right to create and to delete one
  const propertiesKey = edge?.propertiesKey;
  const editable =
    edge?.kind === 'binding' &&
    !edge.implicit &&
    propertiesKey !== undefined &&
    source !== undefined &&
    source.name !== '' &&
    (target?.kind === 'queue' || target?.kind === 'exchange') &&
    access.write('binding.create').writable &&
    access.write('binding.delete').writable;

  const header = node ? (
    <>
      <span className="badge-row">
        <Badge tone={node.kind === 'exchange' ? 'accent' : undefined}>
          {KIND_LABEL[node.kind]}
        </Badge>
        {node.kind !== 'client' && <Badge>{node.type}</Badge>}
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
    <SidePanel
      label="Details"
      header={header}
      actions={
        node &&
        (node.kind === 'queue' || node.kind === 'exchange') &&
        !node.missing &&
        !isCollapsed(node) && (
          <CopyLinkButton
            href={focusHref(
              connId,
              node.vhost,
              node.kind,
              node.name,
              focus?.nodeId === node.id ? focus.depth : undefined,
            )}
          />
        )
      }
      onClose={onClose}
    >
      {declaredBy && <ManagedNotice object={declaredBy} />}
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
          focusSizes={focusSizes}
          bind={
            editing && access.write('binding.create').writable
              ? {
                  fromHere: canStartBinding(node) ? () => onAddBinding(node, 'source') : undefined,
                  toHere: canEndBinding(node) ? () => onAddBinding(node, 'target') : undefined,
                }
              : undefined
          }
          edit={
            editing && nodeEditable(node, access)
              ? { onEdit: () => onEditNode(node, declaredBy), refusal: nodeEditRefusal(node) }
              : undefined
          }
        />
      )}
      {edge && source && target && (
        <EdgeDetails
          connId={connId}
          edge={edge}
          source={source}
          target={target}
          onSelectNode={onSelectNode}
          onEdit={
            editing && editable && propertiesKey !== undefined
              ? () => onEditBinding(source, target, { edge, propertiesKey })
              : undefined
          }
        />
      )}
      {editing ? (
        <DangerZone
          connId={connId}
          environment={access.write('queue.purge').environment}
          node={node}
          edge={edge}
          byId={byId}
          managedBy={declaredBy}
          allowed={(action) => access.write(action).writable}
          onDone={onClose}
        />
      ) : (
        onStartEditing &&
        ((node && (node.kind === 'queue' || node.kind === 'exchange') && !node.missing) ||
          edge?.kind === 'binding') && (
          <section className="topo__section topo__panel-actions">
            <button className="btn btn--sm" onClick={onStartEditing}>
              <Pencil /> Turn on Edit
            </button>
            <p className="field__hint">
              Changing, binding, purging and deleting are offered in edit mode.
            </p>
          </section>
        )
      )}
    </SidePanel>
  );
}
