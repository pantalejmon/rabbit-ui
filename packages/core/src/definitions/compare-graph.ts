import type { Binding, Definitions, Exchange, Policy, Queue } from '../management/resources.js';
import { mergeShovels } from '../shovels/list.js';
import type { ShovelValue } from '../shovels/form.js';
import { buildTopology } from '../topology/build.js';
import {
  displayName,
  type Topology,
  type TopologyEdge,
  type TopologyNode,
} from '../topology/model.js';
import { compareScopeError, type CompareScope, type CompareStatus } from './compare.js';
import { canonical } from './diff.js';

type AnyRecord = Record<string, unknown>;

/** How one node or edge of the compared graph differs between the sides. */
export interface GraphMark {
  status: CompareStatus;
  /** What differs (`changed` only), e.g. `arguments`, `policy`, `routing key`. */
  fields?: string[];
  /** The compared properties as each side has them. */
  source?: AnyRecord;
  target?: AnyRecord;
}

/** Both sides drawn as one graph: every node and edge of either, each with its mark. */
export interface CompareGraph {
  topology: Topology;
  /** By node or edge id. */
  marks: Record<string, GraphMark>;
}

/** Types of the exchanges every vhost has; a definitions export leaves them out. */
const BUILTIN_TYPES: Record<string, string> = {
  'amq.direct': 'direct',
  'amq.fanout': 'fanout',
  'amq.topic': 'topic',
  'amq.headers': 'headers',
  'amq.match': 'headers',
  'amq.rabbitmq.trace': 'topic',
};

const isInternal = (record: AnyRecord) => {
  const args = record.arguments as AnyRecord | undefined;
  return args !== undefined && 'x-internal-purpose' in args;
};

/** One side's lists in `vhost` (when given), moved into `as` – the target's vhost. */
function side(defs: Definitions, vhost: string | undefined, as: string | undefined) {
  const pick = <TResource extends AnyRecord>(list: readonly TResource[] | undefined) =>
    (list ?? [])
      .filter((resource) => vhost === undefined || resource.vhost === vhost)
      .map((resource) => (as === undefined ? resource : { ...resource, vhost: as }));
  const bindings = pick(defs.bindings as AnyRecord[] | undefined).filter(
    (record) => record.source !== '',
  );
  // built-in exchanges are drawn only where bindings use them, the same way on both sides
  const builtins = new Map<string, AnyRecord>();
  for (const binding of bindings) {
    const name = String(binding.source);
    if (name.startsWith('amq.')) {
      builtins.set(`${String(binding.vhost)}\0${name}`, {
        name,
        vhost: binding.vhost,
        type: BUILTIN_TYPES[name] ?? 'topic',
        durable: true,
        auto_delete: false,
        internal: false,
        arguments: {},
      });
    }
  }
  const exchanges = pick(defs.exchanges as AnyRecord[] | undefined).filter(
    (record) =>
      record.name !== '' && !String(record.name).startsWith('amq.') && !isInternal(record),
  );
  const parameters = pick(defs.parameters as AnyRecord[] | undefined);
  return {
    exchanges: [...exchanges, ...builtins.values()] as unknown as Exchange[],
    queues: pick(defs.queues as AnyRecord[] | undefined).filter(
      (record) => !isInternal(record),
    ) as unknown as Queue[],
    bindings: bindings as unknown as Binding[],
    policies: pick(defs.policies as AnyRecord[] | undefined) as unknown as Policy[],
    shovels: mergeShovels(
      parameters
        .filter((parameter) => parameter.component === 'shovel')
        .map((parameter) => ({
          name: String(parameter.name),
          vhost: String(parameter.vhost),
          value: (parameter.value ?? {}) as ShovelValue,
        })),
      undefined,
    ),
  };
}

/** Binding ids carry the arguments too: two header bindings may share a routing key. */
function rekey(edge: TopologyEdge): TopologyEdge {
  if (edge.kind !== 'binding') {
    return edge;
  }
  return {
    ...edge,
    id: `b:${edge.source}>${edge.target}:${edge.routingKey ?? ''}:${canonical(edge.arguments ?? {})}`,
  };
}

function nodeShape(node: TopologyNode): AnyRecord {
  const { 'x-queue-type': _, ...args } = node.arguments;
  return {
    type: node.type,
    durable: node.durable,
    'auto-delete': node.autoDelete,
    ...(node.kind === 'exchange' ? { internal: node.internal ?? false } : {}),
    arguments: args,
    policy: node.policy ?? null,
    'effective policy': node.effectivePolicy,
  };
}

/** How an edge end reads in the details, e.g. `queue orders` or `jobs on broker-b/shop`. */
function endName(node: TopologyNode | undefined, id: string): string {
  if (!node) {
    return id;
  }
  if (node.kind === 'remote') {
    return `${displayName(node)} on ${node.remote?.host || 'this broker'}/${node.remote?.vhost ?? ''}`;
  }
  return `${node.kind} ${displayName(node)}`;
}

function edgeShape(edge: TopologyEdge, nodes: ReadonlyMap<string, TopologyNode>): AnyRecord {
  return {
    from: endName(nodes.get(edge.source), edge.source),
    to: endName(nodes.get(edge.target), edge.target),
    ...(edge.kind === 'dead-letter' ? { 'routing key': edge.routingKey ?? null } : {}),
    ...(edge.origin ? { 'set by': edge.origin } : {}),
  };
}

function mark(source: AnyRecord | undefined, target: AnyRecord | undefined): GraphMark {
  if (!source && !target) {
    // drawn only because something points at it, on both sides
    return { status: 'same' };
  }
  if (!target) {
    return { status: 'only-source', source: source! };
  }
  if (!source) {
    return { status: 'only-target', target: target };
  }
  const fields = Object.keys(source).filter(
    (field) => canonical(source[field]) !== canonical(target[field]),
  );
  return fields.length === 0
    ? { status: 'same', source: source, target: target }
    : { status: 'changed', fields, source: source, target: target };
}

/**
 * The topology of both sides as one graph (docs/editing.md#compare): exchanges, queues,
 * bindings, dead-letter and alternate-exchange edges and shovels, each marked as only in the
 * source, only in the target, changed or the same. Where an object is on both sides the
 * target's version is drawn. Federation links are runtime state and not part of it.
 */
export function compareGraph(
  source: Definitions,
  target: Definitions,
  scope: CompareScope = {},
): CompareGraph {
  const error = compareScopeError(scope);
  if (error) {
    throw new Error(error);
  }
  const vhost = scope.targetVhost;
  const build = (defs: Definitions, from: string | undefined) => {
    const topology = buildTopology({ vhost, ...side(defs, from, vhost) });
    return {
      nodes: topology.nodes,
      byId: new Map(topology.nodes.map((node) => [node.id, node])),
      edges: topology.edges.map(rekey),
    };
  };
  const sourceGraph = build(source, scope.sourceVhost);
  const targetGraph = build(target, scope.targetVhost);

  const marks: Record<string, GraphMark> = {};
  // a node drawn only because something points at it (`missing`) does not exist on that side
  const real = (nodes: TopologyNode[]) =>
    new Map(nodes.filter((node) => !node.missing).map((node) => [node.id, node]));
  const nodesA = real(sourceGraph.nodes);
  const nodesB = real(targetGraph.nodes);
  const drawn = new Map(
    [...sourceGraph.nodes, ...targetGraph.nodes].map((node) => [node.id, node]),
  );
  const nodes = new Map(
    [...drawn].map(([id, node]) => [id, nodesB.get(id) ?? nodesA.get(id) ?? node] as const),
  );
  for (const id of nodes.keys()) {
    const na = nodesA.get(id);
    const nb = nodesB.get(id);
    marks[id] = mark(na && nodeShape(na), nb && nodeShape(nb));
  }

  const edgesA = new Map(sourceGraph.edges.map((edge) => [edge.id, edge]));
  const edgesB = new Map(targetGraph.edges.map((edge) => [edge.id, edge]));
  const edges = new Map([...edgesA, ...edgesB]);
  for (const id of edges.keys()) {
    const ea = edgesA.get(id);
    const eb = edgesB.get(id);
    marks[id] = mark(ea && edgeShape(ea, sourceGraph.byId), eb && edgeShape(eb, targetGraph.byId));
  }

  return {
    topology: {
      vhost: vhost ?? null,
      nodes: [...nodes.values()].sort((leftNode, rightNode) =>
        leftNode.id.localeCompare(rightNode.id),
      ),
      edges: [...edges.values()].sort((leftEdge, rightEdge) =>
        leftEdge.id.localeCompare(rightEdge.id),
      ),
      warnings: [],
      generatedAt: new Date().toISOString(),
    },
    marks,
  };
}
