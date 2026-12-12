import { Pause, Play, Trash2 } from 'lucide-react';
import type { TailState } from './tail.dto';
import type { JSX } from 'react';

function statusText(state: TailState): string {
  switch (state.status) {
    case 'idle':
      return 'Not running';
    case 'starting':
      return 'Starting…';
    case 'live':
      return `Live – at most ${state.maxRatePerSecond} messages a second; the queue holds ${state.queueLimit} more and drops the oldest`;
    case 'ended':
      return state.reason;
  }
}

/** Status line, pause / resume, clear and a filter over what is already shown. */
export function TailControls({
  state,
  paused,
  held,
  filter,
  onFilter,
  onPause,
  onClear,
}: {
  state: TailState;
  paused: boolean;
  /** Messages that arrived while paused. */
  held: number;
  filter: string;
  onFilter: (text: string) => void;
  onPause: (paused: boolean) => void;
  onClear: () => void;
}): JSX.Element {
  return (
    <div className="tail-controls">
      <span
        className={`tail-controls__status tail-controls__status--${state.status}`}
        role="status"
      >
        {statusText(state)}
      </span>
      <input
        className="input tail-controls__filter"
        aria-label="Filter shown messages"
        placeholder="Filter by routing key or payload"
        value={filter}
        onChange={(event) => onFilter(event.target.value)}
      />
      <button
        className="btn btn--sm"
        disabled={state.status !== 'live' && !paused}
        onClick={() => onPause(!paused)}
      >
        {paused ? <Play /> : <Pause />}
        {paused ? `Resume${held > 0 ? ` (${held} new)` : ''}` : 'Pause'}
      </button>
      <button className="btn btn--sm btn--ghost" onClick={onClear}>
        <Trash2 /> Clear
      </button>
    </div>
  );
}
