import type { EdgeKind } from '@rabbit-ui/core/topology/model.dto';

export interface ViewFilters {
  hideDefaultExchange: boolean;
  hideUnusedBuiltins: boolean;
  hideExclusive: boolean;
  hideAutoDelete: boolean;
  /** Stored as "hidden" so edge kinds added later are visible by default. */
  hiddenEdgeKinds: EdgeKind[];
  /** The clients layer: applications and what they publish to and consume from. */
  showClients?: boolean;
}
