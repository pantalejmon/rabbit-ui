import { useReactFlow, useViewportStore } from '@xyflow/react';
import { Maximize, Minus, Plus } from 'lucide-react';

/** Zoom controls in the app's instrument style, with a live zoom readout. */
export function ZoomControls({ onFit }: { onFit: () => void }) {
  const flow = useReactFlow();
  const zoom = useViewportStore((s) => s.transform[2]);
  return (
    <div className="zoomctl" role="group" aria-label="Zoom">
      <button
        onClick={() => void flow.zoomIn({ duration: 150 })}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus size={13} />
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
        <Minus size={13} />
      </button>
      <span className="zoomctl__sep" />
      <button onClick={onFit} aria-label="Fit to screen" title="Fit to screen">
        <Maximize size={12} />
      </button>
    </div>
  );
}
