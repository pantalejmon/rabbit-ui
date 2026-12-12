import { describe, expect, it } from 'vitest';
import { changedStats } from '../src/topology/stats-delta.logic.js';

describe('changedStats', () => {
  it('sends only the nodes whose figures changed', () => {
    const previous = { a: { messages: 1, publishIn: 2 }, b: { messages: 5 } };
    const next = { a: { messages: 1, publishIn: 2 }, b: { messages: 6 } };
    expect(changedStats(previous, next)).toEqual({ b: { messages: 6 } });
  });

  it('counts a node new since the last tick, and a figure that appeared or went away', () => {
    const previous = { a: { messages: 1 }, b: { messages: 1, publishIn: 3 } };
    const next = { a: { messages: 1, publishIn: 0 }, b: { messages: 1 }, c: { messages: 0 } };
    expect(Object.keys(changedStats(previous, next))).toEqual(['a', 'b', 'c']);
  });

  it('is empty when nothing changed', () => {
    const stats = { a: { messages: 1, state: 'running' } };
    expect(changedStats(stats, { a: { messages: 1, state: 'running' } })).toEqual({});
  });
});
