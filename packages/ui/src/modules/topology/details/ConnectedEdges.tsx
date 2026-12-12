import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { EdgeSwatch } from '../canvas/EdgeSwatch';
import { PanelSection } from './SidePanel';
import type { JSX } from 'react';

const KIND_LABEL: Record<TopologyEdge['kind'], string> = {
  binding: 'Binding',
  'dead-letter': 'Dead-letter',
  alternate: 'Alternate',
  shovel: 'Shovel',
  federation: 'Federation',
  publish: 'Publishes',
  consume: 'Consumes',
};

function edgeNote(edge: TopologyEdge): string {
  if (edge.kind !== 'binding') {
    return KIND_LABEL[edge.kind];
  }
  if (edge.routingKey) {
    return edge.routingKey;
  }
  return edge.arguments ? 'Headers' : '—';
}

/** Incoming or outgoing edges of a node; each row selects the node on the other end. */
export function ConnectedEdges({
  title,
  edges,
  byId,
  otherEnd,
  onSelectNode,
}: {
  title: string;
  edges: TopologyEdge[];
  byId: ReadonlyMap<string, TopologyNode>;
  otherEnd: (edge: TopologyEdge) => string;
  onSelectNode: (id: string) => void;
}): JSX.Element | null {
  if (edges.length === 0) {
    return null;
  }
  return (
    <PanelSection title={title} meta={edges.length}>
      <ul className="edge-list">
        {edges.map((edge) => {
          const other = byId.get(otherEnd(edge));
          return (
            <li key={edge.id}>
              <button onClick={() => other && onSelectNode(other.id)} disabled={!other}>
                <EdgeSwatch kind={edge.kind} />
                <span className="edge-list__name">{other ? displayName(other) : 'Unknown'}</span>
                <span className="edge-list__note">{edgeNote(edge)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </PanelSection>
  );
}
