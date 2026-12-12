import { describe, expect, it } from 'vitest';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import {
  exchangeArgumentsOf,
  exchangeFormOf,
} from '../src/modules/topology/editing/exchange-form.logic';
import { queueDraftOf, queueFormOf } from '../src/modules/topology/editing/queue-form.logic';

const node = (over: Partial<TopologyNode>): TopologyNode => ({
  id: 'q:%2F/billing',
  kind: 'queue',
  vhost: '/',
  name: 'billing',
  type: 'quorum',
  durable: true,
  autoDelete: false,
  arguments: {},
  effectivePolicy: {},
  builtin: false,
  ...over,
});

describe('queueFormOf', () => {
  it('puts known arguments in their fields and keeps the others as raw lines', () => {
    const form = queueFormOf(
      node({
        arguments: { 'x-queue-type': 'quorum', 'x-delivery-limit': 5, 'x-custom': 'a' },
      }),
    );
    expect(form.values).toEqual({ 'x-delivery-limit': '5' });
    expect(form.raw).toEqual([{ key: 'x-custom', value: 'a' }]);
  });

  it('gives back the queue as it is when nothing is changed', () => {
    const args = { 'x-delivery-limit': 5, 'x-dead-letter-exchange': 'dlx', 'x-custom': true };
    const queue = node({ arguments: { 'x-queue-type': 'quorum', ...args } });
    expect(queueDraftOf(queueFormOf(queue))).toEqual({
      name: 'billing',
      type: 'quorum',
      durable: true,
      autoDelete: false,
      arguments: args,
    });
  });

  it('drops field values the new type does not take', () => {
    const form = queueFormOf(node({ type: 'classic', arguments: { 'x-max-priority': 10 } }));
    expect(queueDraftOf({ ...form, kind: 'quorum' }).arguments).toEqual({});
    expect(form.values).toEqual({ 'x-max-priority': '10' });
  });
});

describe('exchangeFormOf', () => {
  it('gives back the exchange as it is when nothing is changed', () => {
    const args = { 'alternate-exchange': 'unrouted', 'x-custom': 1 };
    const exchange = node({ kind: 'exchange', type: 'topic', internal: true, arguments: args });
    const form = exchangeFormOf(exchange);
    expect(form).toMatchObject({ type: 'topic', internal: true, alternate: 'unrouted' });
    expect(exchangeArgumentsOf(form)).toEqual(args);
  });

  it('reads the delayed type of a delayed-message exchange', () => {
    const exchange = node({
      kind: 'exchange',
      type: 'x-delayed-message',
      arguments: { 'x-delayed-type': 'topic' },
    });
    const form = exchangeFormOf(exchange);
    expect(form.delayedType).toBe('topic');
    expect(exchangeArgumentsOf(form)).toEqual({ 'x-delayed-type': 'topic' });
  });
});
