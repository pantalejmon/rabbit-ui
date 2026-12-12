import type { Policy } from '../management/resources.dto.js';
import type { NodeKind } from '../topology/model.dto.js';

export interface PolicyTarget {
  kind: NodeKind;
  name: string;
  /** Queue type – needed for `classic_queues`, `quorum_queues`, `streams`. */
  queueType?: string | undefined;
}

export interface PolicyMatch {
  policy: Policy;
  /** Other policies with the same top priority – the broker's choice between them is unspecified. */
  tiedWith: Policy[];
}
