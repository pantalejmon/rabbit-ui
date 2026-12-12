import { useEffect, useMemo, useState } from 'react';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import type { TopologyStreamEvent, UpdateSource } from '@rabbit-ui/core/topology/contract.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { connectionPath, query } from '@platform/api/http.util';
import { StatsStore } from './stats-store';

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
    if (!vhost || intervalMs === 0) {
      return;
    }
    const url = `${connectionPath(connId)}/topology/stream${query({ vhost, interval: String(intervalMs) })}`;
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
      store.merge(e.stats);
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
