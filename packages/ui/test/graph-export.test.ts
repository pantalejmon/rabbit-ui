import { describe, expect, it } from 'vitest';
import type { NodeStats, TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { pngScale } from '../src/modules/topology/export/scene-png.logic';
import { buildScene, fitText, SCENE_LAYOUT } from '../src/modules/topology/export/scene.logic';
import { sceneSvg } from '../src/modules/topology/export/scene-svg.logic';
import type { GraphNode } from '../src/modules/topology/canvas/node-model.dto';
import type { StyleSource } from '../src/modules/topology/export/scene.dto';

/** Tokens resolve to their own name, strokes to a recognisable style per class. */
const style: StyleSource = {
  token: (name) => `color(${name})`,
  stroke: (className) => ({
    color: `stroke(${className})`,
    width: 1.25,
    dash: className.includes('dead-letter') ? [5, 4] : [],
    opacity: 1,
  }),
};

function graphNode(
  kind: TopologyNode['kind'],
  name: string,
  left: number,
  top: number,
  extra: Partial<TopologyNode> = {},
): GraphNode {
  const node = {
    id: `${kind}:${name}`,
    kind,
    vhost: 'shop',
    name,
    type: kind === 'exchange' ? 'topic' : 'classic',
    ...extra,
  } as TopologyNode;
  return {
    id: node.id,
    type: kind,
    position: { x: left, y: top },
    width: 200,
    height: 64,
    data: { node },
  };
}

const edge = (source: string, target: string, extra: Partial<TopologyEdge> = {}): TopologyEdge =>
  ({ id: `${source}->${target}`, kind: 'binding', source, target, ...extra }) as TopologyEdge;

const scene = (
  nodes: GraphNode[],
  edges: TopologyEdge[] = [],
  stats: Record<string, NodeStats> = {},
) => buildScene({ nodes, edges, stats: (id) => stats[id], title: 'Local A · shop', style });

describe('fitText', () => {
  it('keeps text that fits and shortens the rest with an ellipsis', () => {
    expect(fitText('orders', 100, 10, 0.5)).toBe('orders');
    expect(fitText('orders.created.eu', 50, 10, 0.5)).toBe('orders.cr…');
    expect(fitText('anything', 0, 10, 0.5)).toBe('…');
  });
});

describe('buildScene', () => {
  it('moves the graph to start at the padding, below the title', () => {
    const built = scene([
      graphNode('exchange', 'orders', -500, 300),
      graphNode('queue', 'q', -100, 400),
    ]);
    expect(built.nodes[0]).toMatchObject({
      x: SCENE_LAYOUT.PADDING_PX,
      y: SCENE_LAYOUT.PADDING_PX + 40,
    });
    expect(built.width).toBe(400 + 200 + 2 * SCENE_LAYOUT.PADDING_PX);
  });

  it('colours queues by health and names the type and stats', () => {
    const built = scene([graphNode('queue', 'q', 0, 0)], [], {
      'queue:q': { messages: 12, consumers: 0 },
    });
    expect(built.nodes[0]).toMatchObject({
      accent: 'color(--warn)',
      caption: 'classic',
      name: 'q',
      detail: '12 msgs · 0 consumers',
    });
  });

  it('names the default exchange and leaves out stats the broker did not report', () => {
    const built = scene([graphNode('exchange', '', 0, 0)]);
    expect(built.nodes[0]?.name).toBe('(AMQP default)');
    expect(built.nodes[0]?.detail).toBeUndefined();
  });

  it('draws edges between visible nodes only, with their label and stroke class', () => {
    const built = scene(
      [graphNode('exchange', 'orders', 0, 0), graphNode('queue', 'q', 400, 0)],
      [
        edge('exchange:orders', 'queue:q', { routingKey: 'order.#' }),
        edge('exchange:orders', 'queue:filtered-out'),
        edge('queue:q', 'exchange:orders', { kind: 'dead-letter' }),
      ],
    );
    expect(built.edges).toHaveLength(2);
    expect(built.edges[0]).toMatchObject({
      stroke: { color: 'stroke(tedge tedge--binding)' },
      label: { text: 'order.#' },
    });
    expect(built.edges[0]?.path).toMatch(/^M\s*\d/);
    expect(built.edges[1]?.stroke.dash).toEqual([5, 4]);
  });
});

describe('sceneSvg', () => {
  it('is a standalone SVG with escaped text and resolved colours', () => {
    const svg = sceneSvg(
      scene(
        [graphNode('exchange', 'a<b>&"c"', 0, 0), graphNode('queue', 'q', 400, 0)],
        [edge('exchange:a<b>&"c"', 'queue:q', { kind: 'dead-letter' })],
      ),
    );
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('a&lt;b&gt;&amp;&quot;c&quot;');
    expect(svg).not.toContain('var(');
    expect(svg).toContain('stroke-dasharray="5 4"');
    expect(svg).toContain('Local A · shop');
  });
});

describe('pngScale', () => {
  it('draws small graphs at twice the size and shrinks large ones to fit the canvas limits', () => {
    expect(pngScale(1_000, 800)).toBe(2);
    expect(pngScale(40_000, 1_000)).toBeCloseTo(16_384 / 40_000);
    expect(pngScale(10_000, 8_000) ** 2 * 10_000 * 8_000).toBeLessThanOrEqual(16_000_001);
  });
});
