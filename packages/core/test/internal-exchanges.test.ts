import { describe, expect, it } from 'vitest';
import { withInternalExchanges } from '../src/definitions/internal-exchanges.logic.js';
import type { Exchange } from '../src/management/resources.dto.js';

const listed = (name: string, internal: boolean, vhost = 'shop'): Exchange => ({
  name,
  vhost,
  type: 'topic',
  durable: true,
  auto_delete: false,
  internal,
  arguments: {},
});

describe('withInternalExchanges', () => {
  it('puts back internal exchanges a RabbitMQ 4.2+ export left out, without vhost per vhost', () => {
    const defs = withInternalExchanges(
      {
        exchanges: [
          { name: 'orders', type: 'topic', durable: true, auto_delete: false, arguments: {} },
        ] as never,
      },
      [listed('orders', false), listed('audit', true), listed('amq.rabbitmq.trace', true)],
      true,
    );
    expect(defs.exchanges?.map((exchange) => exchange.name)).toEqual(['orders', 'audit']);
    expect(defs.exchanges?.[1]).toEqual({
      name: 'audit',
      type: 'topic',
      durable: true,
      auto_delete: false,
      internal: true,
      arguments: {},
    });
  });

  it('keys a cluster-wide export by vhost', () => {
    const defs = withInternalExchanges(
      { exchanges: [{ ...listed('audit', true, 'shop') }] },
      [listed('audit', true, 'shop'), listed('audit', true, 'staging')],
      false,
    );
    expect(defs.exchanges?.map((exchange) => `${exchange.vhost}/${exchange.name}`)).toEqual([
      'shop/audit',
      'staging/audit',
    ]);
  });

  it('returns an export that lacks nothing unchanged', () => {
    const defs = { exchanges: [listed('audit', true)] };
    expect(withInternalExchanges(defs, [listed('audit', true)], false)).toBe(defs);
    expect(withInternalExchanges({}, [], true)).toEqual({});
  });
});
