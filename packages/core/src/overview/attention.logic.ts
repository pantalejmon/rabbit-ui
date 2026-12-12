import type { FederationLink, Queue, ShovelStatus } from '../management/resources.dto.js';
import type { Attention, Listed } from './attention.dto.js';

/** Listed per kind at most; `total` says how many there are. */
export const ATTENTION_LIMIT = 10;

/** States a queue may be in without anyone needing to look (docs/topology.md, queue health). */
const HEALTHY_QUEUE_STATES: ReadonlySet<string | undefined> = new Set([
  'running',
  'idle',
  'minority',
  undefined,
]);

/** Federation links that are working or on their way there. */
const HEALTHY_LINK_STATES: ReadonlySet<string> = new Set(['running', 'starting']);

function listed<TItem>(all: TItem[], limit: number): Listed<TItem> {
  return { items: all.slice(0, limit), total: all.length };
}

/** The attention list from the broker's queues, shovels and federation links, worst first. */
export function attentionOf(
  input: {
    queues: readonly Queue[];
    shovels: readonly ShovelStatus[] | undefined;
    federationLinks: readonly FederationLink[] | undefined;
  },
  limit = ATTENTION_LIMIT,
): Attention {
  const piling = input.queues
    .filter(
      (queue) =>
        queue.type !== 'stream' && (queue.messages_ready ?? 0) > 0 && (queue.consumers ?? 0) === 0,
    )
    .map((queue) => ({ vhost: queue.vhost, name: queue.name, ready: queue.messages_ready ?? 0 }))
    .sort((leftQueue, rightQueue) => rightQueue.ready - leftQueue.ready);
  const down = input.queues
    .filter((queue) => !HEALTHY_QUEUE_STATES.has(queue.state))
    .map((queue) => ({ vhost: queue.vhost, name: queue.name, state: queue.state ?? 'unknown' }));
  const shovels = (input.shovels ?? [])
    .filter((status) => status.state === 'terminated')
    .map((status) => ({
      vhost: status.vhost,
      name: status.name,
      ...(status.reason !== undefined && { reason: status.reason }),
    }));
  const result: Attention = {
    piling: listed(piling, limit),
    down: listed(down, limit),
    shovels: listed(shovels, limit),
  };
  if (input.federationLinks) {
    const failed = input.federationLinks
      .filter((federationLink) => !HEALTHY_LINK_STATES.has(federationLink.status))
      .map((federationLink) => ({
        vhost: federationLink.vhost,
        upstream: federationLink.upstream,
        object: federationLink.exchange ?? federationLink.queue ?? '',
        status: federationLink.status,
        ...(federationLink.error !== undefined && { error: federationLink.error }),
      }));
    result.federation = listed(failed, limit);
  }
  return result;
}
