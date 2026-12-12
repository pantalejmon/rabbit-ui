import type { Arguments, Binding } from '../management/resources.js';
import type { Topology, TopologyNode } from './model.js';

/**
 * Editing a queue or an exchange (docs/editing.md#editing-queues-and-exchanges). RabbitMQ fixes
 * an object's type, durability and arguments when it is declared, so an edit declares it again
 * and carries over what depends on it: bindings and, for a queue, its messages. A queue keeps
 * its name through a temporary queue – two queues cannot share one.
 */

export type RecreatedObject = 'queue' | 'exchange';

/** A binding to make or remove; `source` is always an exchange. */
export interface BindingSpec {
  source: string;
  destinationType: 'queue' | 'exchange';
  destination: string;
  routingKey: string;
  arguments: Arguments;
}

export type RecreateStep =
  /** Declare `name` with the edited properties. */
  | { kind: 'declare'; object: RecreatedObject; name: string }
  | { kind: 'bind'; binding: BindingSpec }
  | { kind: 'unbind'; binding: BindingSpec }
  /** Move every message of queue `from` to queue `to`, until `from` is empty. */
  | { kind: 'move'; from: string; to: string }
  | { kind: 'delete'; object: RecreatedObject; name: string };

/** Temporary queues of an edit end with this, so they are recognisable if one is left behind. */
export const RECREATE_TEMP_MARK = '.rabbit-ui-edit-';

/** `<name>.rabbit-ui-edit-<yyyymmddhhmmss>`. */
export function recreateTempName(name: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:T]/g, '').replace(/\..*$/, '');
  return `${name}${RECREATE_TEMP_MARK}${stamp}`;
}

/** The bindings an edit carries over: explicit ones, not the default exchange's. */
export function bindingSpecs(bindings: readonly Binding[]): BindingSpec[] {
  return bindings
    .filter((binding) => binding.source !== '')
    .map((binding) => ({
      source: binding.source,
      destinationType: binding.destination_type,
      destination: binding.destination,
      routingKey: binding.routing_key,
      arguments: binding.arguments,
    }));
}

/**
 * The explicit bindings of `node` as the graph shows them – for the preview; the server reads
 * them from the broker. `incoming`: to the node; `outgoing`: from an exchange node.
 */
export function graphBindings(
  topology: Pick<Topology, 'nodes' | 'edges'>,
  node: TopologyNode,
): { incoming: BindingSpec[]; outgoing: BindingSpec[] } {
  const byId = new Map(topology.nodes.map((node) => [node.id, node]));
  const spec = (sourceId: string, targetId: string, key?: string, args?: Arguments) => {
    const source = byId.get(sourceId);
    const target = byId.get(targetId);
    if (!source || !target || source.name === '' || target.kind === 'remote') {
      return undefined;
    }
    return {
      source: source.name,
      destinationType: target.kind === 'queue' ? 'queue' : 'exchange',
      destination: target.name,
      routingKey: key ?? '',
      arguments: args ?? {},
    } satisfies BindingSpec;
  };
  const incoming: BindingSpec[] = [];
  const outgoing: BindingSpec[] = [];
  for (const edge of topology.edges) {
    if (edge.kind !== 'binding' || edge.implicit) {
      continue;
    }
    const binding = spec(edge.source, edge.target, edge.routingKey, edge.arguments);
    if (binding && edge.target === node.id) {
      incoming.push(binding);
    } else if (binding && edge.source === node.id) {
      outgoing.push(binding);
    }
  }
  return { incoming, outgoing };
}

/** Objects whose settings name `node` – dead-letter and alternate exchanges, shovels, links. */
export function referencesTo(
  topology: Pick<Topology, 'nodes' | 'edges'>,
  node: TopologyNode,
): { kind: 'dead-letter' | 'alternate' | 'shovel' | 'federation'; name: string }[] {
  const byId = new Map(topology.nodes.map((node) => [node.id, node]));
  const out: { kind: 'dead-letter' | 'alternate' | 'shovel' | 'federation'; name: string }[] = [];
  for (const edge of topology.edges) {
    if (edge.kind === 'dead-letter' || edge.kind === 'alternate') {
      if (edge.target === node.id) {
        out.push({ kind: edge.kind, name: byId.get(edge.source)?.name ?? edge.source });
      }
    } else if (
      (edge.kind === 'shovel' || edge.kind === 'federation') &&
      (edge.source === node.id || edge.target === node.id)
    ) {
      const name = edge.kind === 'shovel' ? edge.shovel?.name : edge.federation?.upstream;
      out.push({ kind: edge.kind, name: name ?? '' });
    }
  }
  return out;
}

const toQueue = (spec: BindingSpec, queue: string): BindingSpec => ({
  ...spec,
  destination: queue,
});

/**
 * Steps for queue `name` (bound by `bindings`) to become queue `newName` with the edited
 * properties. New messages never lose their route: a queue is bound before the one it replaces
 * is unbound, so for a moment a message may reach both (at least once, as RabbitMQ delivers).
 */
export function queueRecreatePlan(
  name: string,
  newName: string,
  bindings: readonly BindingSpec[],
  tempName: string,
): RecreateStep[] {
  const handOver = (from: string, to: string, declareTo: boolean): RecreateStep[] => [
    ...(declareTo ? [{ kind: 'declare', object: 'queue', name: to } as const] : []),
    ...bindings.map((binding) => ({ kind: 'bind', binding: toQueue(binding, to) }) as const),
    ...bindings.map((binding) => ({ kind: 'unbind', binding: toQueue(binding, from) }) as const),
    { kind: 'move', from, to },
    { kind: 'delete', object: 'queue', name: from },
  ];
  if (newName !== name) {
    return handOver(name, newName, true);
  }
  return [...handOver(name, tempName, true), ...handOver(tempName, name, true)];
}

/**
 * Steps for exchange `name` to become `newName` with the edited properties. `outgoing` are its
 * bindings to queues and exchanges, `incoming` those of other exchanges to it. Deleting an
 * exchange removes its bindings, so they are made again on the new one. Keeping the name means
 * a moment without the exchange: publishing to it then fails (docs/editing.md).
 */
export function exchangeRecreatePlan(
  name: string,
  newName: string,
  outgoing: readonly BindingSpec[],
  incoming: readonly BindingSpec[],
): RecreateStep[] {
  const rebind: RecreateStep[] = [
    ...outgoing.map((spec) => ({ kind: 'bind', binding: { ...spec, source: newName } }) as const),
    ...incoming.map(
      (spec) => ({ kind: 'bind', binding: { ...spec, destination: newName } }) as const,
    ),
  ];
  const remove: RecreateStep = { kind: 'delete', object: 'exchange', name };
  const declare: RecreateStep = { kind: 'declare', object: 'exchange', name: newName };
  return newName === name ? [remove, declare, ...rebind] : [declare, ...rebind, remove];
}

function bindingText(spec: BindingSpec): string {
  const key = spec.routingKey === '' ? '' : ` with key ${spec.routingKey}`;
  return `${spec.source} to ${spec.destinationType} ${spec.destination}${key}`;
}

/** One line per step, for the preview and the progress list. */
export function stepLabel(step: RecreateStep): string {
  switch (step.kind) {
    case 'declare':
      return `Create ${step.object} ${step.name}`;
    case 'bind':
      return `Bind ${bindingText(step.binding)}`;
    case 'unbind':
      return `Unbind ${bindingText(step.binding)}`;
    case 'move':
      return `Move messages from ${step.from} to ${step.to}`;
    case 'delete':
      return `Delete ${step.object} ${step.name}`;
  }
}

export type StepState = 'pending' | 'running' | 'done' | 'failed';

/** An edit in progress or finished, as `GET …/recreate/:job` reports it. */
export interface RecreateJob {
  id: string;
  object: RecreatedObject;
  vhost: string;
  name: string;
  newName: string;
  status: 'running' | 'done' | 'failed';
  steps: { label: string; state: StepState }[];
  /** Messages moved so far, over all move steps. */
  moved: number;
  /** What failed and what state it left behind. */
  error?: string;
}
