import type { ClientLayer } from '@rabbit-ui/core/topology/clients.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';

/** The topology with the clients layer folded in, from `useClientLayer`. */
export interface ClientLayerState {
  topology: Topology | undefined;
  layer: ClientLayer | undefined;
  problem: Error | null;
}
