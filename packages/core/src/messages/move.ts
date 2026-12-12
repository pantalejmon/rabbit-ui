import { versionAtLeast } from '../management/version.js';
import { buildAmqpUri } from '../shovels/amqp-uri.js';
import type { ShovelValue } from '../shovels/form.js';
import { queueId, type Topology } from '../topology/model.js';

/** Temporary move shovels are named with this prefix, so they are recognisable in the shovel list. */
export const MOVE_SHOVEL_PREFIX = 'rabbit-ui-move-';

/** 3.13 rejects `src-predeclared` / `dest-predeclared` as unrecognised terms (checked on 3.13.7). */
const PREDECLARED_SINCE = '4.0.0';

export type MoveDestination =
  | { kind: 'queue'; queue: string }
  /** Empty routing key = keep each message's own routing key. */
  | { kind: 'exchange'; exchange: string; routingKey: string };

/** Local (direct) connection to a vhost: the shovel runs as the user who created it. */
function localUri(vhost: string): string {
  return buildAmqpUri({ scheme: 'amqp', host: '', vhost, params: [] });
}

/** `rabbit-ui-move-<queue>-<yyyymmddhhmmss>`: unique enough for one person moving by hand. */
export function moveShovelName(sourceQueue: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:T]/g, '').replace(/\..*$/, '');
  return `${MOVE_SHOVEL_PREFIX}${sourceQueue}-${stamp}`;
}

/**
 * A dynamic shovel that moves the messages present in `sourceQueue` when it starts and
 * then deletes itself (`src-delete-after: queue-length`). Where the broker supports it, both
 * ends are `predeclared`, so the shovel never declares a queue; on 3.13 it redeclares the
 * existing ones, which is harmless. See docs/messages.md#move-and-replay.
 */
export function moveShovelValue(
  vhost: string,
  sourceQueue: string,
  destination: MoveDestination,
  brokerVersion: string,
): ShovelValue {
  const predeclared = versionAtLeast(brokerVersion, PREDECLARED_SINCE);
  const uri = localUri(vhost);
  const value: ShovelValue = {
    'src-protocol': 'amqp091',
    'src-uri': uri,
    'src-queue': sourceQueue,
    'src-delete-after': 'queue-length',
    'dest-protocol': 'amqp091',
    'dest-uri': uri,
    'ack-mode': 'on-confirm',
  };
  if (predeclared) {
    value['src-predeclared'] = true;
    value['dest-predeclared'] = true;
  }
  if (destination.kind === 'queue') {
    value['dest-queue'] = destination.queue;
  } else {
    value['dest-exchange'] = destination.exchange;
    if (destination.routingKey) {
      value['dest-exchange-key'] = destination.routingKey;
    }
  }
  return value;
}

/**
 * Queues that may dead-letter into `queue`: their dead-letter exchange reaches it through
 * bindings or alternate exchanges. Binding keys are ignored on purpose – the dead-letter
 * routing key is often the message's own – so the list can only be too long, never too
 * short. One entry means a replay target is unambiguous.
 */
export function deadLetterSources(
  topology: Pick<Topology, 'nodes' | 'edges'>,
  vhost: string,
  queue: string,
): string[] {
  const target = queueId(vhost, queue);
  const out = new Map<string, string[]>();
  for (const edge of topology.edges) {
    if (edge.kind === 'binding' || edge.kind === 'alternate') {
      (out.get(edge.source) ?? out.set(edge.source, []).get(edge.source)!).push(edge.target);
    }
  }
  const reaches = (start: string): boolean => {
    const seen = new Set<string>();
    const todo = [start];
    while (todo.length > 0) {
      const id = todo.pop()!;
      if (id === target) {
        return true;
      }
      if (!seen.has(id)) {
        seen.add(id);
        todo.push(...(out.get(id) ?? []));
      }
    }
    return false;
  };
  const byId = new Map(topology.nodes.map((node) => [node.id, node]));
  const sources = new Set<string>();
  for (const edge of topology.edges) {
    if (edge.kind !== 'dead-letter' || edge.source === target) {
      continue;
    }
    const node = byId.get(edge.source);
    if (node?.kind === 'queue' && reaches(edge.target)) {
      sources.add(node.name);
    }
  }
  return [...sources].sort();
}
