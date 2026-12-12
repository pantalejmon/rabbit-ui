import { getBezierPath, Position } from '@xyflow/react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { NodeStats, TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { fmtCompact, fmtRate } from '@platform/format/format.util';
import { EDGE_CURVATURE, edgeClassName, edgeLabel } from '../canvas/edges';
import { nodeColorToken, type GraphNode } from '../canvas/node-model';

/** Space around the graph and above it for the title, in image pixels at scale 1. */
const PADDING_PX = 32;
const TITLE_HEIGHT_PX = 40;
/** Between the parts of a node's detail line – SVG collapses runs of spaces. */
const SEPARATOR = ' · ';
/** Approximate glyph widths, for shortening text that would overflow – SVG does not clip it. */
const MONO_CHAR_PX = 0.62;
const SANS_CHAR_PX = 0.56;
const NODE_PADDING_X_PX = 26;
/** Edge labels are cut at the width the canvas allows them (`.tedge-label`). */
const LABEL_MAX_PX = 200;
const LABEL_PADDING_X_PX = 6;

export const FONT = {
  caption: 11,
  name: 13,
  detail: 11,
  label: 11,
  title: 14,
} as const;

/** How an edge of a given class is drawn – read from the stylesheet, so the canvas and images match. */
export interface StrokeStyle {
  color: string;
  width: number;
  dash: number[];
  opacity: number;
}

/** Resolves theme tokens and edge classes to concrete values (`read-style.ts` in the browser). */
export interface StyleSource {
  token(name: string): string;
  stroke(className: string): StrokeStyle;
}

export interface SceneTheme {
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  sans: string;
  mono: string;
}

export interface SceneNode {
  x: number;
  y: number;
  width: number;
  height: number;
  accent: string;
  caption: string;
  name: string;
  detail?: string;
}

export interface SceneEdge {
  path: string;
  stroke: StrokeStyle;
  label?: { text: string; x: number; y: number; width: number };
}

export interface Scene {
  width: number;
  height: number;
  title: string;
  theme: SceneTheme;
  nodes: SceneNode[];
  edges: SceneEdge[];
}

export interface SceneInput {
  /** The laid-out nodes as on the canvas – positions include what the user dragged. */
  nodes: readonly GraphNode[];
  edges: readonly TopologyEdge[];
  stats: (id: string) => NodeStats | undefined;
  title: string;
  style: StyleSource;
}

/** `text`, shortened with an ellipsis to roughly `width` pixels. */
export function fitText(text: string, width: number, fontPx: number, charEm: number): string {
  const max = Math.floor(width / (fontPx * charEm));
  return text.length <= max ? text : `${text.slice(0, Math.max(max - 1, 0))}…`;
}

function caption(node: TopologyNode): string {
  if (node.kind === 'remote') {
    return `Remote ${node.remote?.object ?? 'exchange'}`;
  }
  return node.kind === 'client' ? 'client' : node.type;
}

function count(value: number, one: string, many: string): string {
  const compacted = fmtCompact(value);
  return `${compacted.value}${compacted.unit} ${value === 1 ? one : many}`;
}

function detail(node: TopologyNode, stats: NodeStats | undefined): string | undefined {
  switch (node.kind) {
    case 'queue':
      return stats?.messages === undefined
        ? undefined
        : `${count(stats.messages, 'msg', 'msgs')}${SEPARATOR}${count(stats.consumers ?? 0, 'consumer', 'consumers')}`;
    case 'exchange':
      return stats?.publishIn === undefined
        ? undefined
        : `In ${fmtRate(stats.publishIn)}${SEPARATOR}Out ${fmtRate(stats.publishOut ?? 0)}`;
    case 'client': {
      const client = node.client;
      return client
        ? `${count(client.connections, 'connection', 'connections')}${SEPARATOR}${client.users.join(', ')}`
        : undefined;
    }
    case 'remote':
      return node.remote ? `${node.remote.host}, ${node.remote.vhost}` : undefined;
  }
}

/** What the image shows: the graph as laid out on the canvas, moved to start at the padding. */
export function buildScene(input: SceneInput): Scene {
  const { style } = input;
  const minX = Math.min(...input.nodes.map((node) => node.position.x));
  const minY = Math.min(...input.nodes.map((node) => node.position.y));
  const maxX = Math.max(...input.nodes.map((node) => node.position.x + (node.width ?? 0)));
  const maxY = Math.max(...input.nodes.map((node) => node.position.y + (node.height ?? 0)));
  const dx = PADDING_PX - minX;
  const dy = PADDING_PX + TITLE_HEIGHT_PX - minY;

  const boxes = new Map<string, SceneNode>();
  for (const graphNode of input.nodes) {
    const node = graphNode.data.node;
    const width = graphNode.width ?? 0;
    const text = width - NODE_PADDING_X_PX;
    const stats = input.stats(node.id);
    const more = detail(node, stats);
    boxes.set(node.id, {
      x: graphNode.position.x + dx,
      y: graphNode.position.y + dy,
      width,
      height: graphNode.height ?? 0,
      accent: style.token(nodeColorToken(node, stats)),
      caption: fitText(caption(node), text, FONT.caption, SANS_CHAR_PX),
      name: fitText(displayName(node), text, FONT.name, MONO_CHAR_PX),
      ...(more ? { detail: fitText(more, text, FONT.detail, SANS_CHAR_PX) } : {}),
    });
  }

  const edges: SceneEdge[] = [];
  for (const edge of input.edges) {
    const source = boxes.get(edge.source);
    const target = boxes.get(edge.target);
    if (!source || !target) {
      continue;
    }
    // handles sit in the middle of the right (source) and left (target) side, as on the canvas
    const [path, lx, ly] = getBezierPath({
      sourceX: source.x + source.width,
      sourceY: source.y + source.height / 2,
      sourcePosition: Position.Right,
      targetX: target.x,
      targetY: target.y + target.height / 2,
      targetPosition: Position.Left,
      curvature: EDGE_CURVATURE,
    });
    const label = edgeLabel(edge);
    const text =
      label && fitText(label, LABEL_MAX_PX - 2 * LABEL_PADDING_X_PX, FONT.label, MONO_CHAR_PX);
    edges.push({
      path,
      stroke: style.stroke(edgeClassName(edge)),
      ...(text
        ? {
            label: {
              text,
              x: lx,
              y: ly,
              width: text.length * FONT.label * MONO_CHAR_PX + 2 * LABEL_PADDING_X_PX,
            },
          }
        : {}),
    });
  }

  return {
    width: maxX - minX + 2 * PADDING_PX,
    height: maxY - minY + 2 * PADDING_PX + TITLE_HEIGHT_PX,
    title: input.title,
    theme: {
      background: style.token('--bg'),
      surface: style.token('--surface-1'),
      border: style.token('--line-strong'),
      text: style.token('--text-1'),
      textMuted: style.token('--text-2'),
      textFaint: style.token('--text-3'),
      sans: style.token('--font-sans'),
      mono: style.token('--font-mono'),
    },
    nodes: [...boxes.values()],
    edges,
  };
}

/** Where the renderers put text and shapes – both use the same numbers. */
export const SCENE_LAYOUT = {
  PADDING_PX,
  /** Baseline of the title, from the top of the image. */
  TITLE_BASELINE_PX: PADDING_PX + 4,
  NODE_RADIUS_PX: 8,
  ACCENT_WIDTH_PX: 3,
  /** Left edge of the text inside a node, after the accent bar (`.tnode__body`). */
  TEXT_X_PX: 14,
  /** Baselines of the caption, name and detail lines, from the node's top. */
  CAPTION_Y_PX: 20,
  NAME_Y_PX: 38,
  DETAIL_Y_PX: 55,
  LABEL_HEIGHT_PX: 18,
  LABEL_RADIUS_PX: 4,
} as const;
