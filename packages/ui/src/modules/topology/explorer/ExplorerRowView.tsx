import { ArrowRightLeft, ChevronRight, Crosshair, Globe, Inbox } from 'lucide-react';
import { displayName, type TopologyEdge, type TopologyNode } from '@rabbit-ui/core/topology/model';
import type { NeighbourRelation } from '@rabbit-ui/core/topology/neighbours';
import { fmtInt } from '@platform/format/format';
import { useNodeStats, type StatsStore } from '../live/stats-store';
import type { ExplorerRow } from './explorer-rows';

const RELATION_LABEL: Record<NeighbourRelation, string> = {
  'bindings-in': 'Bindings in',
  'bindings-out': 'Bindings out',
  alternate: 'Alternate exchange',
  'alternate-of': 'Alternate exchange of',
  'dead-letter': 'Dead-letters to',
  'dead-letter-of': 'Dead letters from',
  'dead-lettered-from': 'Dead letters arrive from',
  'shovel-in': 'Shovelled in from',
  'shovel-out': 'Shovelled out to',
  'federated-from': 'Federated from',
  'federated-to': 'Federated to',
};

const SECTION_LABEL = { queues: 'Queues', exchanges: 'Exchanges' } as const;
const SECTION_ICON = { queues: Inbox, exchanges: ArrowRightLeft } as const;

function NodeIcon({ node }: { node: TopologyNode | undefined }) {
  if (node?.kind === 'queue') {
    return <Inbox aria-hidden />;
  }
  return node?.kind === 'exchange' ? <ArrowRightLeft aria-hidden /> : <Globe aria-hidden />;
}

/** What travels along the edge: the routing key, headers, the shovel – whatever names it. */
function edgeDetail(edge: TopologyEdge, via: TopologyNode | undefined): string | undefined {
  if (via) {
    return `via ${displayName(via)}`;
  }
  switch (edge.kind) {
    case 'binding':
      if (edge.arguments?.['x-match'] !== undefined) {
        return 'headers';
      }
      return edge.routingKey ? edge.routingKey : '(empty key)';
    case 'dead-letter':
      return edge.routingKey ?? 'original key';
    case 'shovel':
      return edge.shovel?.name;
    case 'federation':
      return edge.federation?.upstream;
    default:
      return undefined;
  }
}

function NodeName({ node, fallback }: { node: TopologyNode | undefined; fallback: string }) {
  const name = node ? displayName(node) : fallback;
  const where = node?.remote ? ` on ${node.remote.host}` : '';
  return (
    <span className="explorer__name" title={`${name}${where}`}>
      {name}
    </span>
  );
}

function QueueCount({ store, id }: { store: StatsStore; id: string }) {
  const messages = useNodeStats(store, id)?.messages;
  return messages === undefined ? null : (
    <span className="explorer__meta" title={`${fmtInt(messages)} messages`}>
      {fmtInt(messages)}
    </span>
  );
}

function Details({ node, store }: { node: TopologyNode; store: StatsStore }) {
  const consumers = useNodeStats(store, node.id)?.consumers;
  const facts = [
    node.type,
    node.policy && `policy ${node.policy}`,
    consumers !== undefined && `${fmtInt(consumers)} consumer${consumers === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return (
    <>
      <span className="explorer__facts" title={facts.join(' · ')}>
        {facts.join(' · ')}
      </span>
      <span className="explorer__action" title="Show on graph">
        <Crosshair aria-hidden />
        <span className="sr-only">Show on graph</span>
      </span>
    </>
  );
}

export interface RowProps {
  row: ExplorerRow;
  store: StatsStore;
}

/** The content of one explorer line; the list positions it and handles clicks and keys. */
export function ExplorerRowContent({ row, store }: RowProps) {
  switch (row.type) {
    case 'section': {
      const Icon = SECTION_ICON[row.section];
      return (
        <>
          <ChevronRight className="explorer__chevron" aria-hidden />
          <Icon aria-hidden />
          <span className="explorer__name">{SECTION_LABEL[row.section]}</span>
          <span className="explorer__meta">{fmtInt(row.count)}</span>
        </>
      );
    }
    case 'item': {
      return (
        <>
          <ChevronRight className="explorer__chevron" aria-hidden />
          <NodeIcon node={row.node} />
          <NodeName node={row.node} fallback={row.node.id} />
          {row.node.kind === 'queue' ? (
            <QueueCount store={store} id={row.node.id} />
          ) : (
            <span className="explorer__meta">{row.node.type}</span>
          )}
        </>
      );
    }
    case 'details':
      return <Details node={row.node} store={store} />;
    case 'relation':
      return <span className="explorer__relation">{RELATION_LABEL[row.relation]}</span>;
    case 'neighbour': {
      const detail = edgeDetail(row.neighbour.edge, row.via);
      return (
        <>
          <NodeIcon node={row.node} />
          <NodeName node={row.node} fallback={row.neighbour.nodeId} />
          {detail !== undefined && (
            <span className="explorer__meta explorer__meta--key" title={detail}>
              {detail}
            </span>
          )}
        </>
      );
    }
    case 'empty':
      return <span className="explorer__empty">{row.text}</span>;
  }
}
