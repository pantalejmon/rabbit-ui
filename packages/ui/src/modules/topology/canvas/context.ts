import { createContext, useContext } from 'react';
import type { StatsStore } from '../live/stats-store';

export interface Highlight {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

export interface CanvasContextValue {
  store: StatsStore;
  /** When set, everything not in it is dimmed (simulation result, hover). */
  highlight: Highlight | null;
  ratesAvailable: boolean;
}

export const CanvasContext = createContext<CanvasContextValue | null>(null);

export function useCanvas(): CanvasContextValue {
  const c = useContext(CanvasContext);
  if (!c) {
    throw new Error('useCanvas used outside CanvasContext');
  }
  return c;
}
