import type { NodeStats } from '@rabbit-ui/core/topology/model.dto';
import { useSyncExternalStore } from 'react';
import type { StatsStore } from './stats.store';

export function useNodeStats(store: StatsStore, id: string): NodeStats | undefined {
  return useSyncExternalStore(store.subscribe, () => store.get(id));
}
