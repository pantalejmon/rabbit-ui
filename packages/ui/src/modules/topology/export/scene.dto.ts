import type { NodeStats, TopologyEdge } from '@rabbit-ui/core/topology/model.dto';
import type { GraphNode } from '../canvas/node-model.dto';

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
