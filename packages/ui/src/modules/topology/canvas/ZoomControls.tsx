import { useReactFlow, useViewportStore } from '@xyflow/react';
import { Maximize, Minus, Plus } from 'lucide-react';
import type { JSX } from 'react';

/** Zoom in and out, the current zoom (click for 100 %) and fit to screen. */
export function ZoomControls({ onFit }: { onFit: () => void }): JSX.Element {
  const flow = useReactFlow();
  const zoom = useViewportStore((viewportStore) => viewportStore.transform[2]);
  return (
    <div className="zoomctl" role="group" aria-label="Zoom">
      <button
        onClick={() => void flow.zoomIn({ duration: 150 })}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus />
      </button>
      <button
        className="zoomctl__value"
        onClick={() => void flow.zoomTo(1, { duration: 150 })}
        aria-label="Reset zoom to 100%"
        title="Reset to 100%"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        onClick={() => void flow.zoomOut({ duration: 150 })}
        aria-label="Zoom out"
        title="Zoom out"
      >
        <Minus />
      </button>
      <span className="zoomctl__sep" />
      <button onClick={onFit} aria-label="Fit to screen" title="Fit to screen">
        <Maximize />
      </button>
    </div>
  );
}
