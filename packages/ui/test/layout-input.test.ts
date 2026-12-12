import { describe, expect, it } from 'vitest';
import {
  labelMaxPx,
  layerSpacing,
  layoutEdges,
  MAX_LAYER_SPACING_PX,
  MIN_LAYER_SPACING_PX,
} from '../src/modules/topology/canvas/layout-input.logic';

describe('layoutEdges', () => {
  it("leaves the default exchange's implicit bindings out of the layout", () => {
    const edges = [{ id: 'b1', implicit: true }, { id: 'b2' }, { id: 'dlx', implicit: false }];
    expect(layoutEdges(edges).map((edge) => edge.id)).toEqual(['b2', 'dlx']);
  });
});

describe('layerSpacing', () => {
  it('keeps the minimum gap without labels or with short ones', () => {
    expect(layerSpacing([])).toBe(MIN_LAYER_SPACING_PX);
    expect(layerSpacing([undefined, '#'])).toBe(MIN_LAYER_SPACING_PX);
  });

  it('widens the gap with the longest label, up to the maximum', () => {
    const gap = layerSpacing(['payment.refund', 'k']);
    expect(gap).toBeGreaterThan(MIN_LAYER_SPACING_PX);
    expect(gap).toBeLessThanOrEqual(MAX_LAYER_SPACING_PX);
    expect(layerSpacing(['x'.repeat(500)])).toBe(MAX_LAYER_SPACING_PX);
  });
});

describe('labelMaxPx', () => {
  it('fits a label in its gap with room on both sides', () => {
    expect(labelMaxPx(MAX_LAYER_SPACING_PX)).toBeLessThan(MAX_LAYER_SPACING_PX);
    expect(labelMaxPx(MIN_LAYER_SPACING_PX)).toBeGreaterThan(0);
  });
});
