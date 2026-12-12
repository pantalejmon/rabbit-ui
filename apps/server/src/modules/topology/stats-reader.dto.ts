import type { Topology } from '@rabbit-ui/core/topology/model.dto';

/** Puts stats from a Prometheus source onto the management API's topology, once per tick. */
export interface StatsReader {
  /** Why the last reading failed; `undefined` while it works. */
  readonly problem: string | undefined;
  /** Whether the last reading had rates. */
  readonly hasRates: boolean;
  apply(topology: Topology): Promise<Topology>;
}
