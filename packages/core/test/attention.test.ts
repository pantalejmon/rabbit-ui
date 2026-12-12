import { describe, expect, it } from 'vitest';
import type { FederationLink, Queue, ShovelStatus } from '../src/management/resources.dto.js';
import { attentionOf } from '../src/overview/attention.logic.js';

const queue = (name: string, patch: Partial<Queue> = {}): Queue =>
  ({
    name,
    vhost: 'shop',
    type: 'classic',
    state: 'running',
    messages_ready: 0,
    consumers: 1,
    ...patch,
  }) as Queue;

describe('attentionOf', () => {
  it('lists queues with ready messages and no consumer, most messages first', () => {
    const attention = attentionOf({
      queues: [
        queue('few', { messages_ready: 3, consumers: 0 }),
        queue('many', { messages_ready: 900, consumers: 0 }),
        queue('consumed', { messages_ready: 50, consumers: 2 }),
        queue('empty', { consumers: 0 }),
      ],
      shovels: undefined,
      federationLinks: undefined,
    });
    expect(attention.piling.items.map((item) => item.name)).toEqual(['many', 'few']);
    expect(attention.piling.total).toBe(2);
  });

  it('leaves streams out: they keep their messages for readers to come', () => {
    const attention = attentionOf({
      queues: [queue('audit', { type: 'stream', messages_ready: 7000, consumers: 0 })],
      shovels: undefined,
      federationLinks: undefined,
    });
    expect(attention.piling.total).toBe(0);
  });

  it('cuts every list at the limit but counts them all', () => {
    const queues = Array.from({ length: 15 }, (_, index) =>
      queue(`q${index}`, { messages_ready: index + 1, consumers: 0 }),
    );
    const attention = attentionOf({ queues, shovels: undefined, federationLinks: undefined }, 10);
    expect(attention.piling.items).toHaveLength(10);
    expect(attention.piling.total).toBe(15);
  });

  it('lists queues that are not running, terminated shovels and failing links', () => {
    const attention = attentionOf({
      queues: [queue('crashed', { state: 'crashed' }), queue('fine', { state: 'idle' })],
      shovels: [
        {
          name: 'broken',
          vhost: 'shop',
          type: 'dynamic',
          state: 'terminated',
          reason: 'failed to connect',
        },
        { name: 'ok', vhost: 'shop', type: 'dynamic', state: 'running' },
      ] as ShovelStatus[],
      federationLinks: [
        {
          id: '1',
          node: 'n',
          vhost: 'shop',
          upstream: 'eu',
          type: 'exchange',
          exchange: 'orders',
          status: 'error',
          error: 'unknown_host',
        },
        {
          id: '2',
          node: 'n',
          vhost: 'shop',
          upstream: 'us',
          type: 'exchange',
          exchange: 'orders',
          status: 'starting',
        },
      ] as FederationLink[],
    });
    expect(attention.down.items).toEqual([{ vhost: 'shop', name: 'crashed', state: 'crashed' }]);
    expect(attention.shovels.items).toEqual([
      { vhost: 'shop', name: 'broken', reason: 'failed to connect' },
    ]);
    expect(attention.federation?.items).toEqual([
      { vhost: 'shop', upstream: 'eu', object: 'orders', status: 'error', error: 'unknown_host' },
    ]);
  });

  it('has no federation list when the broker cannot report links', () => {
    expect(
      attentionOf({ queues: [], shovels: [], federationLinks: undefined }).federation,
    ).toBeUndefined();
  });
});
