import type { Dispatch, SetStateAction } from 'react';
export type Selection = { nodeId: string } | { edgeId: string } | null;

export type SidePanel = 'details' | 'simulator' | null;

/** The selected node or edge and the side panel it opens, from `useSelection`. */
export interface SelectionState {
  selectedNodeId: string | undefined;
  selectedEdgeId: string | undefined;
  panel: SidePanel;
  setPanel: Dispatch<SetStateAction<SidePanel>>;
  select: (next: NonNullable<Selection>) => void;
  clearSelection: () => void;
  closePanel: () => void;
}
