import { describe, expect, it } from 'vitest';
import type { FederationLink } from '@rabbit-ui/core/management/resources.dto';
import { linksSummary, linkTarget } from '../src/modules/federation/link-state.logic';

const link = (status: string, extra: Partial<FederationLink> = {}): FederationLink => ({
  id: `id-${status}`,
  node: 'rabbit@a',
  vhost: '/',
  upstream: 'from-a',
  type: 'exchange',
  exchange: 'orders',
  status,
  ...extra,
});

describe('linksSummary', () => {
  it('says there are no links when there are none', () => {
    expect(linksSummary([])).toEqual({ tone: 'off', text: 'No links' });
  });

  it('is ok when every link runs', () => {
    expect(linksSummary([link('running'), link('running')])).toEqual({
      tone: 'ok',
      text: '2 running',
    });
  });

  it('warns while some links are not running yet', () => {
    expect(linksSummary([link('running'), link('starting')])).toEqual({
      tone: 'warn',
      text: '1 of 2 running',
    });
  });

  it('reports failing links before anything else', () => {
    expect(linksSummary([link('error'), link('starting'), link('running')])).toEqual({
      tone: 'err',
      text: '1 of 3 failing',
    });
  });
});

describe('linkTarget', () => {
  it('names the local queue of a queue link', () => {
    expect(
      linkTarget(link('running', { type: 'queue', exchange: undefined, queue: 'jobs' })),
    ).toEqual({
      kind: 'Queue',
      name: 'jobs',
    });
  });
});
