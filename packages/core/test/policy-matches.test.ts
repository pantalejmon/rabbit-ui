import { describe, expect, it } from 'vitest';
import type { Policy } from '../src/management/resources.dto.js';
import { policyMatches } from '../src/policies/policy-matches.logic.js';
import { buildTopology } from '../src/topology/build.logic.js';
import { fixture } from './topology.fixture.js';

const topology = buildTopology({ vhost: 'shop', ...fixture, policies: [] });
const policy = (
  name: string,
  pattern: string,
  priority = 0,
  applyTo = 'queues',
  vhost = 'shop',
): Policy => ({
  name,
  vhost,
  pattern,
  'apply-to': applyTo,
  priority,
  definition: {},
});
const names = (rows: ReturnType<typeof policyMatches>) => rows.map((row) => row.name).sort();

describe('policyMatches', () => {
  it('lists the queues whose name matches the pattern', () => {
    const rows = policyMatches(policy('p', '^orders\\.'), [], topology);
    expect(names(rows)).toEqual([
      'orders.created',
      'orders.dlq',
      'orders.shipped',
      'orders.unrouted',
    ]);
    expect(rows.every((row) => row.applied)).toBe(true);
  });

  it('respects apply-to: exchanges only', () => {
    const rows = policyMatches(policy('p', '^orders', 0, 'exchanges'), [], topology);
    expect(names(rows)).toEqual(['orders', 'orders.dlx', 'orders.unrouted']);
    expect(rows.every((row) => row.kind === 'exchange')).toBe(true);
  });

  it('reports the queue type as kind and narrows to quorum queues', () => {
    const rows = policyMatches(policy('p', '', 0, 'quorum_queues'), [], topology);
    expect(names(rows)).toEqual(['orders.created', 'payments.incoming']);
    expect(rows.every((row) => row.kind === 'quorum')).toBe(true);
  });

  it('marks objects where a higher-priority policy wins as overridden', () => {
    const rows = policyMatches(
      policy('low', '^orders\\.'),
      [policy('high', '^orders\\.created$', 5)],
      topology,
    );
    const created = rows.find((row) => row.name === 'orders.created');
    expect(created).toMatchObject({ applied: false, overriddenBy: 'high' });
    expect(rows.filter((row) => row.applied)).toHaveLength(3);
  });

  it('ignores competing policies of another vhost', () => {
    const rows = policyMatches(
      policy('low', '^orders\\.'),
      [policy('high', '.*', 9, 'queues', 'other')],
      topology,
    );
    expect(rows.every((row) => row.applied)).toBe(true);
  });

  it('does not compete with an older version of itself', () => {
    const rows = policyMatches(
      policy('p', '^orders\\.', 0),
      [policy('p', '^orders\\.', 10)],
      topology,
    );
    expect(rows.every((row) => row.applied)).toBe(true);
  });

  it('skips built-in exchanges', () => {
    const rows = policyMatches(policy('p', '^amq\\.', 0, 'exchanges'), [], topology);
    expect(rows).toEqual([]);
  });

  it('matches nothing for an invalid pattern', () => {
    expect(policyMatches(policy('p', '('), [], topology)).toEqual([]);
  });
});
