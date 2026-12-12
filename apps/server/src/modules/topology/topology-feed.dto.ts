import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract.dto';

export type Send = (event: TopologyStreamEvent) => void;
