import type {
  Binding,
  Exchange,
  FederationLink,
  Policy,
  Queue,
} from '../management/resources.dto.js';
import type { ShovelRow } from '../shovels/list.dto.js';

export interface TopologyInput {
  /** Restrict to one vhost; `undefined` keeps everything given. */
  vhost?: string | undefined;
  exchanges: readonly Exchange[];
  queues: readonly Queue[];
  bindings: readonly Binding[];
  /** Needed to resolve exchange policies and as a fallback for queues. */
  policies?: readonly Policy[] | undefined;
  operatorPolicies?: readonly Policy[] | undefined;
  /** Shovels (all vhosts). Those touching `vhost` become edges. Requires `vhost`. */
  shovels?: readonly ShovelRow[] | undefined;
  /** Federation links. Those of `vhost` become edges from their upstream. Requires `vhost`. */
  federationLinks?: readonly FederationLink[] | undefined;
}
