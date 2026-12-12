import type { Queue } from '@rabbit-ui/core/management/resources.dto';
import { mergeShovels } from '@rabbit-ui/core/shovels/list.logic';
import type { TopologyInput } from '@rabbit-ui/core/topology/build.dto';
import type { RawTopology } from './topology-source.dto.js';

/**
 * The previous queues with fresh stats. A queue missing from `stats` keeps its old figures and one
 * that is new is left out: both are structure changes, which the next structure refresh brings.
 */
export function mergeQueueStats(previous: readonly Queue[], stats: readonly Queue[]): Queue[] {
  const byName = new Map(stats.map((queueStats) => [queueStats.name, queueStats]));
  return previous.map((queue) => {
    const fresh = byName.get(queue.name);
    return fresh ? { ...queue, ...fresh, vhost: queue.vhost } : queue;
  });
}

/** What `buildTopology` takes from a raw read: shovel definitions and statuses merged. */
export function toBuildInput(raw: RawTopology): Omit<TopologyInput, 'vhost'> {
  const { shovelDefs, shovelStatus, ...rest } = raw;
  const shovels = shovelDefs || shovelStatus ? mergeShovels(shovelDefs, shovelStatus) : undefined;
  return { ...rest, shovels };
}
