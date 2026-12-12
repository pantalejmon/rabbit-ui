import { FOCUS_DEPTHS } from './settings.constants';
import { useSettings } from './useSettings';
import type { JSX } from 'react';

/**
 * How many hops around it the graph shows an object opened from the palette or the explorer.
 * Remembered per viewer.
 */
export function FocusDepthPicker({ onPick }: { onPick?: () => void }): JSX.Element {
  const { focusDepth, setFocusDepth } = useSettings();
  return (
    <div
      className="segmented segmented--compact"
      role="group"
      aria-label="Hops shown around an opened object"
      title="Hops shown around an object opened from here"
    >
      {FOCUS_DEPTHS.map((depth) => (
        <button
          type="button"
          key={depth}
          aria-pressed={focusDepth === depth}
          aria-label={`${depth} ${depth === 1 ? 'hop' : 'hops'}`}
          onClick={() => {
            setFocusDepth(depth);
            onPick?.();
          }}
        >
          {depth}
        </button>
      ))}
    </div>
  );
}
