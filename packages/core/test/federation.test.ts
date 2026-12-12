import { describe, expect, it } from 'vitest';
import { federationOverview } from '../src/federation/overview.logic.js';
import {
  emptyUpstreamSetForm,
  setUpstreams,
  upstreamSetFormFromValue,
  upstreamSetValueFromForm,
  validateUpstreamSet,
} from '../src/federation/upstream-set.logic.js';
import {
  emptyUpstreamForm,
  upstreamFormFromValue,
  upstreamValueFromForm,
  validateUpstream,
} from '../src/federation/upstream.logic.js';
import type { FederationLink, Policy } from '../src/management/resources.dto.js';
import { hasErrors } from '../src/platform/form-issue.logic.js';

const STORED = {
  uri: 'amqp://fed:secret@rabbit-a:5672/shop',
  exchange: 'orders',
  'ack-mode': 'on-publish',
  'max-hops': 2,
  expires: 3_600_000,
  'trust-user-id': true,
  'queue-type': 'quorum',
};

describe('upstream form', () => {
  it('round-trips a stored value, keeping keys the form does not model', () => {
    const form = upstreamFormFromValue('from-a', '/', STORED);
    expect(form).toMatchObject({
      uris: [STORED.uri],
      exchange: 'orders',
      ackMode: 'on-publish',
      maxHops: 2,
      expires: 3_600_000,
      trustUserId: true,
      extra: { 'queue-type': 'quorum' },
    });
    expect(upstreamValueFromForm(form)).toEqual(STORED);
  });

  it('leaves unset numbers, names and flags out, so the broker defaults apply', () => {
    const form = { ...emptyUpstreamForm(), name: 'u', uris: ['amqp://h'] };
    expect(upstreamValueFromForm(form)).toEqual({ uri: 'amqp://h', 'ack-mode': 'on-confirm' });
  });

  it('writes several URIs as a failover list and drops blank ones', () => {
    const form = { ...emptyUpstreamForm(), uris: ['amqp://a', ' ', 'amqp://b'] };
    expect(upstreamValueFromForm(form)['uri']).toEqual(['amqp://a', 'amqp://b']);
    expect(upstreamFormFromValue('u', '/', { uri: ['amqp://a', 'amqp://b'] }).uris).toEqual([
      'amqp://a',
      'amqp://b',
    ]);
  });

  it('falls back to on-confirm for an unknown ack mode', () => {
    expect(upstreamFormFromValue('u', '/', { uri: 'amqp://h', 'ack-mode': 'x' }).ackMode).toBe(
      'on-confirm',
    );
  });
});

describe('validateUpstream', () => {
  const valid = { ...emptyUpstreamForm(), name: 'u', uris: ['amqp://h'] };

  it('accepts a minimal upstream', () => {
    expect(hasErrors(validateUpstream(valid))).toBe(false);
  });

  it('requires a name and a URI, and reports URIs that cannot be parsed', () => {
    const issues = validateUpstream({ ...valid, name: ' ', uris: [''] });
    expect(issues.map((issue) => issue.field)).toEqual(['name', 'uris']);
    expect(validateUpstream({ ...valid, uris: ['http://h'] })).toContainEqual(
      expect.objectContaining({ field: 'uris.0', severity: 'error' }),
    );
  });

  it('refuses numbers below their minimum and fractions', () => {
    const issues = validateUpstream({ ...valid, maxHops: 0, prefetchCount: 1.5, messageTtl: 0 });
    expect(
      issues.filter((issue) => issue.severity === 'error').map((issue) => issue.field),
    ).toEqual(['prefetchCount', 'maxHops']);
  });

  it('warns that no-ack loses messages in flight', () => {
    expect(validateUpstream({ ...valid, ackMode: 'no-ack' })).toContainEqual(
      expect.objectContaining({ field: 'ackMode', severity: 'warning' }),
    );
  });
});

describe('upstream sets', () => {
  it('round-trips members with their overrides', () => {
    const value = [{ upstream: 'a' }, { upstream: 'b', exchange: 'x', 'max-hops': 3 }];
    const form = upstreamSetFormFromValue('s', '/', value);
    expect(form.members[1]).toEqual({
      upstream: 'b',
      exchange: 'x',
      queue: '',
      extra: { 'max-hops': 3 },
    });
    expect(upstreamSetValueFromForm(form)).toEqual(value);
  });

  it('drops empty members', () => {
    const form = { ...emptyUpstreamSetForm(), name: 's' };
    expect(upstreamSetValueFromForm(form)).toEqual([]);
  });

  it('resolves "all" to every upstream, as the broker does', () => {
    expect(setUpstreams('all', [{ upstream: 'a' }], ['a', 'b'])).toEqual(['a', 'b']);
    expect(setUpstreams('s', [{ upstream: 'a' }], ['a', 'b'])).toEqual(['a']);
  });

  it('refuses the reserved name "all" and an empty set', () => {
    const issues = validateUpstreamSet({ ...emptyUpstreamSetForm(), name: 'all' }, ['a']);
    expect(
      issues.filter((issue) => issue.severity === 'error').map((issue) => issue.field),
    ).toEqual(['name', 'members']);
  });

  it('warns about unknown and repeated upstreams', () => {
    const member = (upstream: string) => ({ upstream, exchange: '', queue: '', extra: {} });
    const issues = validateUpstreamSet(
      { name: 's', vhost: '/', members: [member('a'), member('ghost'), member('a')] },
      ['a'],
    );
    expect(issues.map((issue) => [issue.field, issue.severity])).toEqual([
      ['members.1.upstream', 'warning'],
      ['members.2.upstream', 'warning'],
    ]);
  });
});

describe('federationOverview', () => {
  const policy = (name: string, definition: Record<string, unknown>, vhost = '/'): Policy => ({
    name,
    vhost,
    pattern: `^${name}$`,
    'apply-to': 'exchanges',
    priority: 0,
    definition,
  });
  const link: FederationLink = {
    id: 'l1',
    node: 'rabbit@b',
    vhost: '/',
    upstream: 'from-a',
    type: 'exchange',
    exchange: 'orders',
    status: 'running',
  };
  const overview = federationOverview({
    upstreams: [
      { name: 'from-c', vhost: '/', component: 'federation-upstream', value: { uri: 'amqp://c' } },
      { name: 'from-a', vhost: '/', component: 'federation-upstream', value: STORED },
      { name: 'from-a', vhost: 'other', component: 'federation-upstream', value: STORED },
    ],
    sets: [
      {
        name: 'pair',
        vhost: '/',
        component: 'federation-upstream-set',
        value: [{ upstream: 'from-a' }, { upstream: 'ghost' }],
      },
    ],
    links: [link, { ...link, id: 'l2', vhost: 'other' }],
    policies: [
      policy('direct', { 'federation-upstream': 'from-a' }),
      policy('via-set', { 'federation-upstream-set': 'pair' }),
      policy('via-all', { 'federation-upstream-set': 'all' }),
      policy('elsewhere', { 'federation-upstream': 'from-a' }, 'other'),
      policy('unrelated', { 'max-length': 10 }),
    ],
  });

  it('sorts upstreams by vhost and name and masks their passwords', () => {
    expect(overview.upstreams.map((upstream) => `${upstream.vhost}/${upstream.name}`)).toEqual([
      '//from-a',
      '//from-c',
      'other/from-a',
    ]);
    expect(overview.upstreams[0]?.definition['uri']).toBe('amqp://fed:***@rabbit-a:5672/shop');
  });

  it('finds the policies that federate from an upstream, directly, by a set or by "all"', () => {
    expect(overview.upstreams[0]?.policies).toEqual([
      { name: 'direct', pattern: '^direct$', applyTo: 'exchanges' },
      { name: 'via-set', pattern: '^via-set$', applyTo: 'exchanges', viaSet: 'pair' },
      { name: 'via-all', pattern: '^via-all$', applyTo: 'exchanges', viaSet: 'all' },
    ]);
    expect(overview.upstreams[1]?.policies.map((policy) => policy.name)).toEqual(['via-all']);
    expect(overview.upstreams[2]?.policies.map((policy) => policy.name)).toEqual(['elsewhere']);
  });

  it('gives each upstream its sets and its links, per vhost', () => {
    expect(overview.upstreams[0]).toMatchObject({ sets: ['pair'], links: [{ id: 'l1' }] });
    expect(overview.upstreams[1]).toMatchObject({ sets: [], links: [] });
    expect(overview.upstreams[2]?.links.map((link) => link.id)).toEqual(['l2']);
  });

  it('lists the policies of a set and the upstreams it names that do not exist', () => {
    expect(overview.sets[0]).toMatchObject({
      name: 'pair',
      missing: ['ghost'],
      policies: [{ name: 'via-set' }],
    });
  });
});
