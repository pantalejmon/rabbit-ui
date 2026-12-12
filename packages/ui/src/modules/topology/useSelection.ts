import { useCallback, useState } from 'react';
import type { Selection, SelectionState, SidePanel } from './selection.dto';

export const REVEAL_ZOOM = 0.9;
export const REVEAL_DURATION_MS = 300;
/** A created node is selected one frame after it appears, once React Flow knows its position. */
export const REVEAL_DELAY_MS = 50;

/** What is selected and which side panel is open. */
export function useSelection(): SelectionState {
  const [selection, setSelection] = useState<Selection>(null);
  const [panel, setPanel] = useState<SidePanel>(null);

  const select = useCallback((next: NonNullable<Selection>) => {
    setSelection(next);
    setPanel('details');
  }, []);

  const clearSelection = useCallback(() => {
    setSelection(null);
    setPanel((current) => (current === 'details' ? null : current));
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
    setSelection(null);
  }, []);

  return {
    selectedNodeId: selection && 'nodeId' in selection ? selection.nodeId : undefined,
    selectedEdgeId: selection && 'edgeId' in selection ? selection.edgeId : undefined,
    panel,
    setPanel,
    select,
    clearSelection,
    closePanel,
  };
}
