import { buildAmqpUri } from '../shovels/amqp-uri.js';
import type { ShovelValue } from '../shovels/form.js';
import { queueId, type Topology } from '../topology/model.js';

/** Temporary move shovels are named with this prefix, so they are recognisable in the shovel list. */
export const MOVE_SHOVEL_PREFIX = 'rabbit-ui-move-';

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
 * then deletes itself (`src-delete-after: queue-length`). Both ends must already exist
 * (`predeclared`), so a typo never creates a queue. See docs/messages.md#move-and-replay.
 */
export function moveShovelValue(
  vhost: string,
  sourceQueue: string,
  destination: MoveDestination,
): ShovelValue {
  const uri = localUri(vhost);
  const value: ShovelValue = {
    'src-protocol': 'amqp091',
    'src-uri': uri,
    'src-queue': sourceQueue,
    'src-predeclared': true,
    'src-delete-after': 'queue-length',
    'dest-protocol': 'amqp091',
    'dest-uri': uri,
    'dest-predeclared': true,
    'ack-mode': 'on-confirm',
  };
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
  for (const e of topology.edges) {
    if (e.kind === 'binding' || e.kind === 'alternate') {
      (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e.target);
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
  const byId = new Map(topology.nodes.map((n) => [n.id, n]));
  const sources = new Set<string>();
  for (const e of topology.edges) {
    if (e.kind !== 'dead-letter' || e.source === target) {
      continue;
    }
    const node = byId.get(e.source);
    if (node?.kind === 'queue' && reaches(e.target)) {
      sources.add(node.name);
    }
  }
  return [...sources].sort();
}
