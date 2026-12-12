import { describe, expect, it } from 'vitest';
import type { Queue } from '@rabbit-ui/core/management/resources.dto';
import { mergeQueueStats } from '../src/modules/topology/topology-source.logic.js';

const queue = (name: string, patch: Partial<Queue> = {}): Queue =>
  ({
    name,
    vhost: 'shop',
    type: 'classic',
    arguments: { 'x-max-length': 10 },
    messages: 0,
    ...patch,
  }) as Queue;

describe('mergeQueueStats', () => {
  it('takes fresh counts and keeps what only the structure read has', () => {
    const [merged] = mergeQueueStats([queue('orders')], [{ name: 'orders', messages: 7 } as Queue]);
    expect(merged).toMatchObject({
      name: 'orders',
      vhost: 'shop',
      messages: 7,
      arguments: { 'x-max-length': 10 },
    });
  });

  it('keeps a queue the stats read missed and leaves out one it alone saw', () => {
    const merged = mergeQueueStats(
      [queue('gone', { messages: 3 })],
      [{ name: 'new', messages: 1 } as Queue],
    );
    expect(merged.map((merged) => [merged.name, merged.messages])).toEqual([['gone', 3]]);
  });
});
