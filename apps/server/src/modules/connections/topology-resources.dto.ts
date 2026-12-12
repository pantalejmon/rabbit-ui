import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator';

export interface ManagedObjects {
  /** By discovered connection id. */
  byConnection: ReadonlyMap<string, readonly ManagedObject[]>;
  notes: string[];
}
