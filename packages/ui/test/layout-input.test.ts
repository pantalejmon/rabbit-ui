import { describe, expect, it } from 'vitest';
import { layoutEdges } from '../src/modules/topology/canvas/layout-input';

describe('layoutEdges', () => {
  it("leaves the default exchange's implicit bindings out of the layout", () => {
    const edges = [{ id: 'b1', implicit: true }, { id: 'b2' }, { id: 'dlx', implicit: false }];
    expect(layoutEdges(edges).map((e) => e.id)).toEqual(['b2', 'dlx']);
  });
});
