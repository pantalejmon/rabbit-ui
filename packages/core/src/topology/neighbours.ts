import { topicMatches } from './routing.js';
import { displayName, type Topology, type TopologyEdge, type TopologyNode } from './model.js';

/**
 * How a neighbour relates to the element it is listed under (docs/topology.md#explorer).
 * Directions follow the messages: `-in` / `-from` / `-of` lead to the element, the rest away.
 */
export type NeighbourRelation =
  | 'bindings-in'
  | 'bindings-out'
  | 'alternate'
  | 'alternate-of'
  | 'dead-letter'
  | 'dead-letter-of'
  | 'dead-lettered-from'
  | 'shovel-in'
  | 'shovel-out'
  | 'federated-from'
  | 'federated-to';

/** The order relations are listed in: upstream first, then downstream. */
export const NEIGHBOUR_RELATIONS: readonly NeighbourRelation[] = [
  'bindings-in',
  'alternate-of',
  'dead-letter-of',
  'dead-lettered-from',
  'shovel-in',
  'federated-from',
  'bindings-out',
  'alternate',
  'dead-letter',
  'shovel-out',
  'federated-to',
];

export interface Neighbour {
  nodeId: string;
  /** The edge that connects them; for `dead-lettered-from` the queue's dead-letter edge. */
  edge: TopologyEdge;
  /** `dead-lettered-from` only: the dead-letter exchange in between. */
  viaId?: string;
}

export interface NeighbourGroup {
  relation: NeighbourRelation;
  neighbours: Neighbour[];
}

/** The explorer lists broker objects; the clients layer exists only on the graph. */
type ObjectEdgeKind = Exclude<TopologyEdge['kind'], 'publish' | 'consume'>;

const OUTGOING: Record<ObjectEdgeKind, NeighbourRelation> = {
  binding: 'bindings-out',
  alternate: 'alternate',
  'dead-letter': 'dead-letter',
  shovel: 'shovel-out',
  federation: 'federated-to',
};

const INCOMING: Record<ObjectEdgeKind, NeighbourRelation> = {
  binding: 'bindings-in',
  alternate: 'alternate-of',
  'dead-letter': 'dead-letter-of',
  shovel: 'shovel-in',
  federation: 'federated-from',
};

/**
 * Whether a message dead-lettered with `routingKey` can take `binding`. Unknown (the original
 * key, headers and plugin exchanges) counts as possible – the list shows what may arrive.
 */
function mayRoute(exchange: TopologyNode | undefined, binding: TopologyEdge, routingKey?: string) {
  // Dead-lettering through the default exchange reaches a queue only by naming it; with the
  // original key it could be any queue, and listing it under every one would say nothing.
  if (binding.implicit) {
    return routingKey !== undefined && binding.routingKey === routingKey;
  }
  if (routingKey === undefined || exchange === undefined) {
    return true;
  }
  switch (exchange.type) {
    case 'direct':
      return binding.routingKey === routingKey;
    case 'topic':
      return topicMatches(binding.routingKey ?? '', routingKey);
    default:
      return true;
  }
}

/**
 * The element's direct neighbourhood, grouped by relation in `NEIGHBOUR_RELATIONS` order (empty
 * groups left out, neighbours sorted by name). The default exchange's implicit bindings are
 * left out, as on the graph. A queue also lists the queues whose dead letters can reach it
 * through an exchange bound to it.
 */
export function neighbours(t: Pick<Topology, 'nodes' | 'edges'>, nodeId: string): NeighbourGroup[] {
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const groups = new Map<NeighbourRelation, Neighbour[]>();
  const add = (relation: NeighbourRelation, neighbour: Neighbour) => {
    (groups.get(relation) ?? groups.set(relation, []).get(relation)!).push(neighbour);
  };

  const bindingsIn: TopologyEdge[] = [];
  for (const e of t.edges) {
    if (e.target === nodeId && e.kind === 'binding') {
      bindingsIn.push(e);
    }
    if (e.implicit || e.kind === 'publish' || e.kind === 'consume') {
      continue;
    }
    if (e.source === nodeId) {
      add(OUTGOING[e.kind], { nodeId: e.target, edge: e });
    }
    if (e.target === nodeId) {
      add(INCOMING[e.kind], { nodeId: e.source, edge: e });
    }
  }

  if (byId.get(nodeId)?.kind === 'queue' && bindingsIn.length > 0) {
    const intoQueue = new Map(bindingsIn.map((b) => [b.source, b]));
    const seen = new Set<string>();
    for (const e of t.edges) {
      const binding = e.kind === 'dead-letter' ? intoQueue.get(e.target) : undefined;
      if (
        binding &&
        e.source !== nodeId &&
        !seen.has(e.source) &&
        mayRoute(byId.get(e.target), binding, e.routingKey)
      ) {
        seen.add(e.source);
        add('dead-lettered-from', { nodeId: e.source, edge: e, viaId: e.target });
      }
    }
  }

  const name = (id: string) => {
    const node = byId.get(id);
    return node ? displayName(node) : id;
  };
  return NEIGHBOUR_RELATIONS.filter((r) => groups.has(r)).map((relation) => ({
    relation,
    neighbours: groups.get(relation)!.sort((a, b) => name(a.nodeId).localeCompare(name(b.nodeId))),
  }));
}
