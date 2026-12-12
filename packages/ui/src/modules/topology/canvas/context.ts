import { createContext, useContext } from 'react';
import type { GraphMark } from '@rabbit-ui/core/definitions/compare-graph.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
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
  /** Compare page: how each node and edge differs between the two sides. */
  marks?: Readonly<Record<string, GraphMark>>;
  /** Objects declared in Kubernetes, by `managedKey` (docs/kubernetes.md#topology-operator). */
  managed?: ReadonlyMap<string, ManagedObject>;
  /** An edge's label covers the edge where it sits: clicking it selects the edge. */
  onSelectEdge: (id: string) => void;
}

export const CanvasContext = createContext<CanvasContextValue | null>(null);

export function useCanvas(): CanvasContextValue {
  const contextValue = useContext(CanvasContext);
  if (!contextValue) {
    throw new Error('useCanvas used outside CanvasContext');
  }
  return contextValue;
}
