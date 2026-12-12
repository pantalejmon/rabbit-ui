import { useSyncExternalStore } from 'react';
import type { StatsStore } from './stats.store';

/** Re-renders on every stats tick – for panels that show history. */
export function useStatsVersion(store: StatsStore): number {
  return useSyncExternalStore(store.subscribe, () => store.version);
}
