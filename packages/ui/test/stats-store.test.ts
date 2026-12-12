import { describe, expect, it } from 'vitest';
import { StatsStore } from '../src/modules/topology/live/stats-store';

describe('StatsStore.merge', () => {
  it('keeps the nodes a tick does not mention, and every sparkline advances', () => {
    const store = new StatsStore();
    store.update({ a: { messages: 1 }, b: { messages: 2 } });
    store.merge({ b: { messages: 3 } });
    expect(store.get('a')).toEqual({ messages: 1 });
    expect(store.get('b')).toEqual({ messages: 3 });
    expect(store.historyOf('a')?.messages).toEqual([1, 1]);
    expect(store.historyOf('b')?.messages).toEqual([2, 3]);
  });

  it('keeps the same object for an unchanged node, so it does not re-render', () => {
    const store = new StatsStore();
    store.update({ a: { messages: 1 } });
    const before = store.get('a');
    store.merge({});
    expect(store.get('a')).toBe(before);
  });
});
