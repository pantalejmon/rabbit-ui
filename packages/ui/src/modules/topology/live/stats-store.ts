import { useSyncExternalStore } from 'react';
import type { NodeStats } from '@rabbit-ui/core/topology/model.dto';

/** Samples kept per node for the sparklines. */
const HISTORY_SAMPLES = 60;

export interface StatsHistory {
  messages: number[];
  publishIn: number[];
}

/**
 * Holds live stats outside React state so a stats tick re-renders only the
 * nodes whose numbers changed, not the whole graph.
 */
export class StatsStore {
  private stats: Record<string, NodeStats> = {};
  private readonly history = new Map<string, StatsHistory>();
  private readonly listeners = new Set<() => void>();
  version = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get(id: string): NodeStats | undefined {
    return this.stats[id];
  }

  historyOf(id: string): StatsHistory | undefined {
    return this.history.get(id);
  }

  update(next: Record<string, NodeStats>): void {
    const merged: Record<string, NodeStats> = {};
    for (const [id, stats] of Object.entries(next)) {
      const previous = this.stats[id];
      // keep the old object when nothing changed – useSyncExternalStore then skips the render
      merged[id] = previous && shallowEqual(previous, stats) ? previous : stats;
      const history = this.history.get(id) ?? { messages: [], publishIn: [] };
      pushSample(history.messages, stats.messages ?? 0);
      pushSample(history.publishIn, stats.publishIn ?? 0);
      this.history.set(id, history);
    }
    this.stats = merged;
    this.notify();
  }

  /**
   * Applies a stats tick that carries only the nodes that changed: the others keep their figures
   * and still get a sample, so every sparkline advances once per tick.
   */
  merge(changed: Record<string, NodeStats>): void {
    this.update({ ...this.stats, ...changed });
  }

  reset(): void {
    this.stats = {};
    this.history.clear();
    this.notify();
  }

  private notify(): void {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }
}

function pushSample(samples: number[], value: number): void {
  samples.push(value);
  if (samples.length > HISTORY_SAMPLES) {
    samples.shift();
  }
}

function shallowEqual(left: object, right: object): boolean {
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) {
    return false;
  }
  return keys.every(
    (key) => (left as Record<string, unknown>)[key] === (right as Record<string, unknown>)[key],
  );
}

export function useNodeStats(store: StatsStore, id: string): NodeStats | undefined {
  return useSyncExternalStore(store.subscribe, () => store.get(id));
}

/** Re-renders on every stats tick – for panels that show history. */
export function useStatsVersion(store: StatsStore): number {
  return useSyncExternalStore(store.subscribe, () => store.version);
}
