import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import type { UpdateSource } from '@rabbit-ui/core/topology/contract.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { StatsStore } from './stats.store';

export type StreamStatus = 'connecting' | 'live' | 'paused' | 'error';

export interface TopologyStream {
  topology: Topology | undefined;
  store: StatsStore;
  source: UpdateSource | undefined;
  problem: ApiProblem | undefined;
  status: StreamStatus;
  lastUpdate: number | undefined;
}
