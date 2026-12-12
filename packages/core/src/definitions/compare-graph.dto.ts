import type { Topology } from '../topology/model.dto.js';
import type { CompareStatus } from './compare.dto.js';
import type { AnyRecord } from './any-record.dto.js';

/** How one node or edge of the compared graph differs between the sides. */
export interface GraphMark {
  status: CompareStatus;
  /** What differs (`changed` only), e.g. `arguments`, `policy`, `routing key`. */
  fields?: string[];
  /** The compared properties as each side has them. */
  source?: AnyRecord;
  target?: AnyRecord;
}

/** Both sides drawn as one graph: every node and edge of either, each with its mark. */
export interface CompareGraph {
  topology: Topology;
  /** By node or edge id. */
  marks: Record<string, GraphMark>;
}
