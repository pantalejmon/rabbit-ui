import type { TopologyStreamEvent } from '@rabbit-ui/core/topology/contract';

export type Send = (event: TopologyStreamEvent) => void;
