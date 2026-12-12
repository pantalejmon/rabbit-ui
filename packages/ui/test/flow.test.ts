import { describe, expect, it } from 'vitest';
import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';
import { edgeRate, flowAnimation, roundedRate } from '../src/modules/topology/canvas/flow.logic';

const edge = (kind: TopologyEdge['kind'], extra: Partial<TopologyEdge> = {}): TopologyEdge => ({
  id: 'e',
  kind,
  source: 's',
  target: 't',
  ...extra,
});

describe('flowAnimation', () => {
  it('draws nothing without traffic', () => {
    expect(flowAnimation(0)).toBeUndefined();
    expect(flowAnimation(-1)).toBeUndefined();
    expect(flowAnimation(Number.NaN)).toBeUndefined();
  });

  it('sends a dot as often as messages come while that is slow enough to see', () => {
    expect(flowAnimation(1)).toMatchObject({ gapS: 1, travelS: 2.2, dots: 3 });
    expect(flowAnimation(0.2)?.gapS).toBeCloseTo(1 / roundedRate(0.2));
  });

  it('shows a lone message crossing, then nothing until the next one', () => {
    const slow = flowAnimation(0.1)!;
    expect(slow.dots).toBe(1);
    expect(slow.periodS).toBeCloseTo(10);
    expect(slow.travelS).toBeCloseTo(2.9);
  });

  it('moves faster and denser as the rate grows, up to a steady stream', () => {
    const rates = [0.5, 5, 50, 5000].map((rate) => flowAnimation(rate)!);
    for (let index = 1; index < rates.length; index++) {
      expect(rates[index]!.travelS).toBeLessThanOrEqual(rates[index - 1]!.travelS);
      expect(rates[index]!.gapS).toBeLessThanOrEqual(rates[index - 1]!.gapS);
    }
    expect(rates.at(-1)).toMatchObject({ travelS: 0.8 });
    expect(rates.at(-1)!.dots).toBeLessThanOrEqual(16);
    expect(rates.at(-1)!.gapS).toBeGreaterThanOrEqual(0.12);
  });

  it('keeps the same animation for small changes of the rate', () => {
    expect(flowAnimation(10)).toEqual(flowAnimation(10.8));
  });
});

describe('edgeRate', () => {
  it('gives a binding at most what its exchange routes out and its queue takes in', () => {
    expect(edgeRate(edge('binding'), { publishOut: 20 }, { publishIn: 5 })).toBe(5);
    expect(edgeRate(edge('binding'), { publishOut: 2 }, { publishIn: 5 })).toBe(2);
    expect(edgeRate(edge('binding'), undefined, { publishIn: 5 })).toBe(0);
  });

  it('counts a running shovel by what it takes from its queue', () => {
    const shovel = { name: 's', vhost: '/', type: 'dynamic' as const };
    expect(
      edgeRate(
        edge('shovel', { shovel: { ...shovel, state: 'running' } }),
        { deliver: 3 },
        undefined,
      ),
    ).toBe(3);
    expect(
      edgeRate(
        edge('shovel', { shovel: { ...shovel, state: 'terminated' } }),
        { deliver: 3 },
        undefined,
      ),
    ).toBe(0);
  });

  it('takes publish rates from the edge and consumption from the queue', () => {
    expect(edgeRate(edge('publish', { publishRate: 7 }), undefined, undefined)).toBe(7);
    expect(edgeRate(edge('consume'), { deliver: 4 }, undefined)).toBe(4);
  });

  it('has no rate for dead-letter and alternate-exchange edges', () => {
    expect(edgeRate(edge('dead-letter'), { publishOut: 9 }, { publishIn: 9 })).toBe(0);
  });
});
