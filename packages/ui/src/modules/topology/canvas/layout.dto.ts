export interface LayoutInput {
  nodes: Array<{ id: string; width: number; height: number }>;
  edges: Array<{ id: string; source: string; target: string }>;
  /** Gap between layers, wide enough for the edge labels (`layerSpacing`). */
  layerSpacingPx: number;
}

export type Positions = Map<string, { x: number; y: number }>;
