import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';

export type ExplorerSection = 'queues' | 'exchanges';

/** One line of the explorer. Every line has the same height, which keeps the list virtual. */
export type ExplorerRow =
  | {
      type: 'section';
      key: string;
      section: ExplorerSection;
      /** Unknown until the topology has loaded – not 0. */
      count: number | undefined;
      open: boolean;
    }
  | { type: 'item'; key: string; node: TopologyNode };

export interface ExplorerState {
  open: Readonly<Record<ExplorerSection, boolean>>;
  filter: string;
}
