import { Pencil, Plus } from 'lucide-react';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { StatsStore } from '../live/stats.store';
import { ArgumentsTable } from './ArgumentsTable';
import { ClientProperties } from './ClientProperties';
import { ConnectedEdges } from './ConnectedEdges';
import { ConsumersSection } from './ConsumersSection';
import { FocusControls } from './FocusControls';
import { ExchangeStats, QueueStats } from './LiveStats';
import { MessageLinks } from './MessageLinks';
import { NodeProperties, RemoteEndpoint } from './NodeProperties';
import { PanelSection } from './SidePanel';
import type { FocusState } from '../view-graph.dto';
import type { JSX } from 'react';

/** Name of a group member from its node id (`q:<vhost>/<name>`). */
const memberName = (id: string): string => decodeURIComponent(id.split('/').slice(1).join('/'));

export function NodeDetails({
  connId,
  node,
  topology,
  byId,
  store,
  focus,
  onFocus,
  onSelectNode,
  onSimulate,
  edit,
  bind,
  focusSizes,
}: {
  connId: string;
  node: TopologyNode;
  topology: Topology;
  byId: ReadonlyMap<string, TopologyNode>;
  store: StatsStore;
  focus: FocusState | null;
  onFocus: (focus: FocusState | null) => void;
  onSelectNode: (id: string) => void;
  onSimulate: (exchangeId: string) => void;
  /** Present when the user may edit the node; `refusal` says why it cannot be edited now. */
  edit?: { onEdit: () => void; refusal: string | undefined } | undefined;
  focusSizes?: readonly number[] | undefined;
  /** New bindings from or to this node, where the user may create them. */
  bind?: { fromHere?: (() => void) | undefined; toHere?: (() => void) | undefined } | undefined;
}): JSX.Element {
  const group = isCollapsed(node) ? node.group : undefined;
  const hasPolicy =
    node.policy || node.operatorPolicy || Object.keys(node.effectivePolicy).length > 0;
  const policyNames = [node.policy, node.operatorPolicy && `operator ${node.operatorPolicy}`]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      {node.kind === 'queue' && !group && <QueueStats node={node} store={store} />}
      {node.kind === 'exchange' && !node.missing && !group && (
        <ExchangeStats node={node} store={store} />
      )}
      {!group && <MessageLinks connId={connId} node={node} />}
      {group && (
        <PanelSection title="Group members" meta={group.memberIds.length}>
          <ul className="edge-list">
            {group.memberIds.map((id) => (
              <li key={id}>
                <button onClick={() => onSelectNode(id)}>
                  <span className="edge-list__name">{memberName(id)}</span>
                </button>
              </li>
            ))}
          </ul>
        </PanelSection>
      )}
      <ConnectedEdges
        title="Incoming"
        edges={topology.edges.filter((edge) => edge.target === node.id)}
        byId={byId}
        otherEnd={(edge) => edge.source}
        onSelectNode={onSelectNode}
      />
      <ConnectedEdges
        title="Outgoing"
        edges={topology.edges.filter((edge) => edge.source === node.id)}
        byId={byId}
        otherEnd={(edge) => edge.target}
        onSelectNode={onSelectNode}
      />
      <FocusControls
        node={node}
        sizes={focusSizes}
        focus={focus}
        onFocus={onFocus}
        onSimulate={onSimulate}
      />
      <RemoteEndpoint node={node} />
      {node.client && <ClientProperties client={node.client} />}
      {!group && !node.missing && !node.remote && !node.client && <NodeProperties node={node} />}
      <ArgumentsTable title="Arguments" args={node.arguments} />
      {hasPolicy && (
        <ArgumentsTable
          title="Effective policy"
          meta={policyNames}
          args={node.effectivePolicy}
          shadowedBy={node.arguments}
        />
      )}
      {node.kind === 'queue' && !group && <ConsumersSection connId={connId} node={node} />}
      {(edit || bind?.fromHere || bind?.toHere) && (
        <section className="topo__section topo__panel-actions">
          {edit && (
            <button
              className="btn btn--sm"
              onClick={edit.onEdit}
              disabled={edit.refusal !== undefined}
            >
              <Pencil /> Edit {node.kind}
            </button>
          )}
          {bind?.fromHere && (
            <button className="btn btn--sm" onClick={bind.fromHere}>
              <Plus /> Bind to…
            </button>
          )}
          {bind?.toHere && (
            <button className="btn btn--sm" onClick={bind.toHere}>
              <Plus /> Bind from an exchange…
            </button>
          )}
          {edit?.refusal && <p className="field__hint">{edit.refusal}</p>}
        </section>
      )}
    </>
  );
}
