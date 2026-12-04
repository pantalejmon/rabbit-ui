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

const isInternal = (o: AnyRecord) => {
  const args = o.arguments as AnyRecord | undefined;
  return args !== undefined && 'x-internal-purpose' in args;
};

/** One side's lists in `vhost` (when given), moved into `as` – the target's vhost. */
function side(defs: Definitions, vhost: string | undefined, as: string | undefined) {
  const pick = <T extends AnyRecord>(list: readonly T[] | undefined) =>
    (list ?? [])
      .filter((o) => vhost === undefined || o.vhost === vhost)
      .map((o) => (as === undefined ? o : { ...o, vhost: as }));
  const bindings = pick(defs.bindings as AnyRecord[] | undefined).filter((b) => b.source !== '');
  // built-in exchanges are drawn only where bindings use them, the same way on both sides
  const builtins = new Map<string, AnyRecord>();
  for (const b of bindings) {
    const name = String(b.source);
    if (name.startsWith('amq.')) {
      builtins.set(`${String(b.vhost)}\0${name}`, {
        name,
        vhost: b.vhost,
        type: BUILTIN_TYPES[name] ?? 'topic',
        durable: true,
        auto_delete: false,
        internal: false,
        arguments: {},
      });
    }
  }
  const exchanges = pick(defs.exchanges as AnyRecord[] | undefined).filter(
    (x) => x.name !== '' && !String(x.name).startsWith('amq.') && !isInternal(x),
  );
  const parameters = pick(defs.parameters as AnyRecord[] | undefined);
  return {
    exchanges: [...exchanges, ...builtins.values()] as unknown as Exchange[],
    queues: pick(defs.queues as AnyRecord[] | undefined).filter(
      (q) => !isInternal(q),
    ) as unknown as Queue[],
    bindings: bindings as unknown as Binding[],
    policies: pick(defs.policies as AnyRecord[] | undefined) as unknown as Policy[],
    shovels: mergeShovels(
      parameters
        .filter((p) => p.component === 'shovel')
        .map((p) => ({
          name: String(p.name),
          vhost: String(p.vhost),
          value: (p.value ?? {}) as ShovelValue,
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

function nodeShape(n: TopologyNode): AnyRecord {
  const { 'x-queue-type': _, ...args } = n.arguments;
  return {
    type: n.type,
    durable: n.durable,
    'auto-delete': n.autoDelete,
    ...(n.kind === 'exchange' ? { internal: n.internal ?? false } : {}),
    arguments: args,
    policy: n.policy ?? null,
    'effective policy': n.effectivePolicy,
  };
}

/** How an edge end reads in the details, e.g. `queue orders` or `jobs on broker-b/shop`. */
function endName(n: TopologyNode | undefined, id: string): string {
  if (!n) {
    return id;
  }
  if (n.kind === 'remote') {
    return `${displayName(n)} on ${n.remote?.host || 'this broker'}/${n.remote?.vhost ?? ''}`;
  }
  return `${n.kind} ${displayName(n)}`;
}

function edgeShape(e: TopologyEdge, nodes: ReadonlyMap<string, TopologyNode>): AnyRecord {
  return {
    from: endName(nodes.get(e.source), e.source),
    to: endName(nodes.get(e.target), e.target),
    ...(e.kind === 'dead-letter' ? { 'routing key': e.routingKey ?? null } : {}),
    ...(e.origin ? { 'set by': e.origin } : {}),
  };
}

function mark(a: AnyRecord | undefined, b: AnyRecord | undefined): GraphMark {
  if (!a && !b) {
    // drawn only because something points at it, on both sides
    return { status: 'same' };
  }
  if (!b) {
    return { status: 'only-source', source: a! };
  }
  if (!a) {
    return { status: 'only-target', target: b };
  }
  const fields = Object.keys(a).filter((f) => canonical(a[f]) !== canonical(b[f]));
  return fields.length === 0
    ? { status: 'same', source: a, target: b }
    : { status: 'changed', fields, source: a, target: b };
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
    const t = buildTopology({ vhost, ...side(defs, from, vhost) });
    return {
      nodes: t.nodes,
      byId: new Map(t.nodes.map((n) => [n.id, n])),
      edges: t.edges.map(rekey),
    };
  };
  const a = build(source, scope.sourceVhost);
  const b = build(target, scope.targetVhost);

  const marks: Record<string, GraphMark> = {};
  // a node drawn only because something points at it (`missing`) does not exist on that side
  const real = (nodes: TopologyNode[]) =>
    new Map(nodes.filter((n) => !n.missing).map((n) => [n.id, n]));
  const nodesA = real(a.nodes);
  const nodesB = real(b.nodes);
  const drawn = new Map([...a.nodes, ...b.nodes].map((n) => [n.id, n]));
  const nodes = new Map(
    [...drawn].map(([id, n]) => [id, nodesB.get(id) ?? nodesA.get(id) ?? n] as const),
  );
  for (const id of nodes.keys()) {
    const na = nodesA.get(id);
    const nb = nodesB.get(id);
    marks[id] = mark(na && nodeShape(na), nb && nodeShape(nb));
  }

  const edgesA = new Map(a.edges.map((e) => [e.id, e]));
  const edgesB = new Map(b.edges.map((e) => [e.id, e]));
  const edges = new Map([...edgesA, ...edgesB]);
  for (const id of edges.keys()) {
    const ea = edgesA.get(id);
    const eb = edgesB.get(id);
    marks[id] = mark(ea && edgeShape(ea, a.byId), eb && edgeShape(eb, b.byId));
  }

  return {
    topology: {
      vhost: vhost ?? null,
      nodes: [...nodes.values()].sort((x, y) => x.id.localeCompare(y.id)),
      edges: [...edges.values()].sort((x, y) => x.id.localeCompare(y.id)),
      warnings: [],
      generatedAt: new Date().toISOString(),
    },
    marks,
  };
}
