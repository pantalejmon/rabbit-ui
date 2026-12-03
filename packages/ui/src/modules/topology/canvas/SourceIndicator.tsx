import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone';
import type { StreamStatus, TopologyStream } from '../live/useTopologyStream';

const STATUS_TONE: Record<StreamStatus, Tone> = {
  live: 'ok',
  error: 'err',
  paused: 'off',
  connecting: 'warn',
};
const MS_PER_S = 1000;

/** How the graph stays current: live events or polling, and how often. */
export function SourceIndicator({ stream }: { stream: TopologyStream }) {
  const { status, source } = stream;
  let text = 'Connecting';
  if (status === 'paused') {
    text = 'Updates paused';
  } else if (status === 'error') {
    text = 'Update failed';
  } else if (source) {
    text = `${source.mode === 'events' ? 'Live events' : 'Polling'}, ${source.intervalMs / MS_PER_S} s`;
  }
  const title =
    source?.mode === 'events'
      ? 'Structure changes arrive live from rabbitmq_event_exchange; statistics are polled.'
      : (source?.note ?? 'The topology is polled.');
  return (
    <span className="topo__source" title={title}>
      <StatusDot tone={STATUS_TONE[status]} pulse={status === 'connecting'} />
      {text}
    </span>
  );
}
