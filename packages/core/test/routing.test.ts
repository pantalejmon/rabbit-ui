import { describe, expect, it } from 'vitest';
import { buildTopology } from '../src/topology/build.js';
import { exchangeId as X, queueId as Q } from '../src/topology/model.js';
import { headersMatch, simulateRoute, topicMatches } from '../src/topology/routing.js';
import { fixture } from './topology.fixture.js';

const topology = buildTopology({ vhost: 'shop', ...fixture });

describe('topicMatches', () => {
  it.each([
    ['order.created', 'order.created', true],
    ['order.*', 'order.created', true],
    ['order.*', 'order.eu.created', false],
    ['order.#', 'order', true],
    ['order.#', 'order.eu.created', true],
    ['#', '', true],
    ['#', 'anything.at.all', true],
    ['*.shipped', 'order.shipped', true],
    ['order.*.shipped', 'order.eu.shipped', true],
    ['order.*.shipped', 'order.shipped', false],
    ['#.shipped', 'order.eu.shipped', true],
    ['a.#.b', 'a.b', true],
    ['a.#.b', 'a.x.y.b', true],
    ['a.#.#.b', 'a.b', true],
    ['', '', true],
    ['', 'a', false],
    ['*', '', false],
  ])('%s ~ %s → %s', (pattern, key, expected) => expect(topicMatches(pattern, key)).toBe(expected));
});

describe('headersMatch', () => {
  it('any / all', () => {
    expect(headersMatch({ 'x-match': 'any', region: 'eu', country: 'pl' }, { region: 'eu' })).toBe(
      true,
    );
    expect(headersMatch({ 'x-match': 'all', region: 'eu', country: 'pl' }, { region: 'eu' })).toBe(
      false,
    );
    expect(headersMatch({ region: 'eu' }, { region: 'eu', other: 1 })).toBe(true); // default all
  });
  it('ignores x- keys unless -with-x', () => {
    expect(headersMatch({ 'x-match': 'all', 'x-id': '1' }, {})).toBe(true);
    expect(headersMatch({ 'x-match': 'all-with-x', 'x-id': '1' }, {})).toBe(false);
  });
  it('compares numbers and strings loosely', () =>
    expect(headersMatch({ n: 1 }, { n: '1' })).toBe(true));
});

describe('simulateRoute', () => {
  it('routes via topic bindings and exchange-to-exchange bindings', () => {
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'orders'),
      routingKey: 'order.created',
    });
    expect(routeResult.queues.sort()).toEqual(
      [Q('shop', 'audit.log'), Q('shop', 'orders.created')].sort(),
    );
    expect(routeResult.exchanges).toContain(X('shop', 'audit'));
    expect(routeResult.unroutable).toBe(false);
  });

  it('names the bindings each exchange matched and where they lead', () => {
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'orders'),
      routingKey: 'order.created',
    });
    const first = routeResult.steps.find(
      (step) => step.nodeId === X('shop', 'orders') && step.matches,
    );
    expect(first?.matches).toContainEqual({
      binding: '"order.created"',
      destination: 'queue orders.created',
    });
  });

  it('uses the alternate exchange only when no binding matched', () => {
    // payments has no catch-all binding → unknown key goes to its policy AE
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'payments'),
      routingKey: 'payment.unknown',
    });
    expect(routeResult.queues).toEqual([Q('shop', 'orders.unrouted')]);
    expect(routeResult.steps.some((step) => step.message.includes('alternate exchange'))).toBe(
      true,
    );
  });

  it('e2e match counts as a match – the AE is not used', () => {
    // orders binds "#" to audit, so nothing is ever unroutable at orders itself
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'orders'),
      routingKey: 'order.cancelled',
    });
    expect(routeResult.queues).toEqual([Q('shop', 'audit.log')]);
  });

  it('supports CC routing keys', () => {
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'payments'),
      routingKey: 'payment.incoming',
      cc: ['payment.refund'],
    });
    expect(routeResult.queues.sort()).toEqual(
      [Q('shop', 'payments.incoming'), Q('shop', 'payments.refunds')].sort(),
    );
  });

  it('routes headers exchanges', () => {
    expect(
      simulateRoute(topology, {
        exchangeId: X('shop', 'events.headers'),
        routingKey: '',
        headers: { country: 'pl' },
      }).queues,
    ).toEqual([Q('shop', 'events.eu')]);
    expect(
      simulateRoute(topology, {
        exchangeId: X('shop', 'events.headers'),
        routingKey: '',
        headers: { country: 'de' },
      }).unroutable,
    ).toBe(true);
  });

  it('routes the default exchange by queue name', () => {
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', ''),
      routingKey: 'orders.dlq',
    });
    expect(routeResult.queues).toEqual([Q('shop', 'orders.dlq')]);
  });

  it('marks plugin exchange types as uncertain instead of unroutable', () => {
    const routeResult = simulateRoute(topology, { exchangeId: X('shop', 'hash'), routingKey: 'x' });
    expect(routeResult).toMatchObject({
      uncertain: [X('shop', 'hash')],
      unroutable: false,
      queues: [],
    });
  });

  it('warns about publishing to internal exchanges', () => {
    const routeResult = simulateRoute(topology, {
      exchangeId: X('shop', 'audit'),
      routingKey: 'x',
    });
    expect(routeResult.steps[0]).toMatchObject({ tone: 'warn' });
  });
});
