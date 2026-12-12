import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';

/** A binding being edited: the edge and the key the broker knows it by. */
export interface EditedBinding {
  edge: TopologyEdge;
  propertiesKey: string;
}
