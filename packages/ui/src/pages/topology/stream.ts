import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type {
  ApiProblem,
  NodeStats,
  Topology,
  TopologyStreamEvent,
  UpdateSource,
} from '@rabbit-ui/core';

const HISTORY = 60;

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
  private history = new Map<string, StatsHistory>();
  private listeners = new Set<() => void>();
  version = 0;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  get(id: string): NodeStats | undefined {
    return this.stats[id];
  }

  historyOf(id: string): StatsHistory | undefined {
    return this.history.get(id);
  }

  update(next: Record<string, NodeStats>) {
    const merged: Record<string, NodeStats> = {};
    for (const [id, s] of Object.entries(next)) {
      const prev = this.stats[id];
      // Keep the old object when nothing changed – useSyncExternalStore skips the render.
      merged[id] = prev && shallowEqual(prev, s) ? prev : s;
      const h = this.history.get(id) ?? { messages: [], publishIn: [] };
      push(h.messages, s.messages ?? 0);
      push(h.publishIn, s.publishIn ?? 0);
      this.history.set(id, h);
    }
    this.stats = merged;
    this.version++;
    this.listeners.forEach((l) => l());
  }

  reset() {
    this.stats = {};
    this.history.clear();
    this.version++;
    this.listeners.forEach((l) => l());
  }
}

function push(a: number[], v: number) {
  a.push(v);
  if (a.length > HISTORY) a.shift();
}

function shallowEqual(a: object, b: object) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

export function useNodeStats(store: StatsStore, id: string): NodeStats | undefined {
  return useSyncExternalStore(store.subscribe, () => store.get(id));
}

/** Re-renders on every stats tick – for panels that show history. */
export function useStatsVersion(store: StatsStore): number {
  return useSyncExternalStore(store.subscribe, () => store.version);
}

export type StreamStatus = 'connecting' | 'live' | 'paused' | 'error';

export interface TopologyStream {
  topology: Topology | undefined;
  store: StatsStore;
  source: UpdateSource | undefined;
  problem: ApiProblem | undefined;
  status: StreamStatus;
  lastUpdate: number | undefined;
}

/** Subscribes to the server's topology stream (SSE). `intervalMs` 0 pauses it. */
export function useTopologyStream(
  connId: string,
  vhost: string | undefined,
  intervalMs: number,
): TopologyStream {
  const store = useMemo(() => new StatsStore(), []);
  const [topology, setTopology] = useState<Topology>();
  const [source, setSource] = useState<UpdateSource>();
  const [problem, setProblem] = useState<ApiProblem>();
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [lastUpdate, setLastUpdate] = useState<number>();

  // Reset when switching broker or vhost.
  const [prevKey, setPrevKey] = useState(`${connId}\0${vhost}`);
  if (prevKey !== `${connId}\0${vhost}`) {
    setPrevKey(`${connId}\0${vhost}`);
    setTopology(undefined);
    setProblem(undefined);
    setStatus('connecting');
    store.reset();
  }

  useEffect(() => {
    if (!vhost || intervalMs === 0) return;
    const url = `/api/connections/${encodeURIComponent(connId)}/topology/stream?vhost=${encodeURIComponent(vhost)}&interval=${intervalMs}`;
    const es = new EventSource(url);
    const on = <T extends TopologyStreamEvent['type']>(
      type: T,
      fn: (e: Extract<TopologyStreamEvent, { type: T }>) => void,
    ) => es.addEventListener(type, (m) => fn(JSON.parse((m as MessageEvent<string>).data)));

    on('topology', (e) => {
      setTopology(e.topology);
      store.update(
        Object.fromEntries(e.topology.nodes.filter((n) => n.stats).map((n) => [n.id, n.stats!])),
      );
      setProblem(undefined);
      setStatus('live');
      setLastUpdate(Date.now());
    });
    on('stats', (e) => {
      store.update(e.stats);
      setProblem(undefined);
      setStatus('live');
      setLastUpdate(Date.now());
    });
    on('source', (e) => setSource(e.source));
    on('problem', (e) => {
      setProblem(e.problem);
      setStatus('error');
    });
    es.onerror = () => setStatus((s) => (s === 'live' ? 'connecting' : s));
    return () => es.close();
  }, [connId, vhost, intervalMs, store]);

  return {
    topology,
    store,
    source,
    problem,
    status: intervalMs === 0 ? 'paused' : status,
    lastUpdate,
  };
}
