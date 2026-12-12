import { describe, expect, it } from 'vitest';
import { fitTargets } from '../src/modules/topology/canvas/fit-targets.logic';
import type { GraphNode } from '../src/modules/topology/canvas/node-model.dto';

const SIZE = { width: 200, height: 60 };
const node = (id: string, left: number, top: number): GraphNode =>
  ({ id, type: 'queue', position: { x: left, y: top }, data: {}, ...SIZE }) as unknown as GraphNode;
const ids = (nodes: GraphNode[] | undefined) => nodes?.map((graphNode) => graphNode.id);
const VIEW = { width: 1000, height: 600 };
const MIN_ZOOM = 0.5;

describe('fitTargets', () => {
  it('fits everything when the graph is readable at the minimum zoom', () => {
    expect(fitTargets([node('a', 0, 0), node('b', 1500, 900)], VIEW, MIN_ZOOM)).toBeUndefined();
  });

  it('has nothing to fit for no nodes or an unmeasured viewport', () => {
    expect(fitTargets([], VIEW, MIN_ZOOM)).toBeUndefined();
    expect(fitTargets([node('a', 0, 0)], { width: 0, height: 0 }, MIN_ZOOM)).toBeUndefined();
  });

  it('starts a graph too big to read at its top-left node, not at its empty middle', () => {
    // two far apart columns: the middle of their bounds holds no node
    const nodes = [
      node('left-top', 100, 50),
      node('left-next', 100, 200),
      node('left-far', 100, 9000),
      node('right', 20000, 50),
    ];
    expect(ids(fitTargets(nodes, VIEW, MIN_ZOOM))).toEqual(['left-top', 'left-next']);
  });

  it('keeps only nodes that fit whole within the window at the minimum zoom', () => {
    const nodes = [
      node('anchor', 0, 0),
      node('edge', 1800, 0),
      node('cut', 1850, 0),
      node('far', 0, 50000),
    ];
    expect(ids(fitTargets(nodes, VIEW, MIN_ZOOM))).toEqual(['anchor', 'edge']);
  });
});
