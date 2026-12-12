import { describe, expect, it } from 'vitest';
import { queueLengthLimit } from '../src/topology/queue-limits.logic.js';
import type { TopologyNode } from '../src/topology/model.dto.js';

const queue = (over: Partial<TopologyNode> = {}): TopologyNode => ({
  id: 'q:%2F/q1',
  kind: 'queue',
  vhost: '/',
  name: 'q1',
  type: 'classic',
  durable: true,
  autoDelete: false,
  arguments: {},
  effectivePolicy: {},
  builtin: false,
  ...over,
});

describe('queueLengthLimit', () => {
  it('is undefined without a limit', () => {
    expect(queueLengthLimit(queue())).toBeUndefined();
  });

  it('takes the argument alone', () => {
    expect(queueLengthLimit(queue({ arguments: { 'x-max-length': 100 } }))).toEqual({
      limit: 100,
      source: 'argument',
    });
  });

  it('takes the policy alone', () => {
    expect(
      queueLengthLimit(queue({ policy: 'cap', effectivePolicy: { 'max-length': 50 } })),
    ).toEqual({ limit: 50, source: 'policy' });
  });

  it('applies the lower of argument and policy', () => {
    const both = { arguments: { 'x-max-length': 100 }, effectivePolicy: { 'max-length': 50 } };
    expect(queueLengthLimit(queue(both))).toEqual({ limit: 50, source: 'policy' });
    const argLower = { arguments: { 'x-max-length': 10 }, effectivePolicy: { 'max-length': 50 } };
    expect(queueLengthLimit(queue(argLower))).toEqual({ limit: 10, source: 'argument' });
  });

  it('keeps a limit of zero', () => {
    expect(queueLengthLimit(queue({ arguments: { 'x-max-length': 0 } }))?.limit).toBe(0);
  });

  it('ignores values that are not non-negative numbers', () => {
    expect(queueLengthLimit(queue({ arguments: { 'x-max-length': '100' } }))).toBeUndefined();
    expect(queueLengthLimit(queue({ effectivePolicy: { 'max-length': -1 } }))).toBeUndefined();
  });

  it('is undefined for streams and exchanges', () => {
    expect(queueLengthLimit(queue({ type: 'stream', arguments: { 'x-max-length': 5 } }))).toBe(
      undefined,
    );
    expect(queueLengthLimit(queue({ kind: 'exchange', arguments: { 'x-max-length': 5 } }))).toBe(
      undefined,
    );
  });
});
