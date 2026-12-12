import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import type { StreamStatus, TopologyStream } from '../live/topology-stream.dto';
import type { JSX } from 'react';

const STATUS_TONE: Record<StreamStatus, Tone> = {
  live: 'ok',
  error: 'err',
  paused: 'off',
  connecting: 'warn',
};
const MS_PER_S = 1000;

/** Server notes may or may not end with a full stop; the tooltip adds more sentences after them. */
function sentence(text: string): string {
  return /[.…!?]$/.test(text) ? text : `${text}.`;
}

/** How the graph stays current: live events or polling, how often, and where stats come from. */
export function SourceIndicator({ stream }: { stream: TopologyStream }): JSX.Element {
  const { status, source } = stream;
  const statsFailing = source?.statsProblem !== undefined;
  let text = 'Connecting';
  if (status === 'paused') {
    text = 'Updates paused';
  } else if (status === 'error') {
    text = 'Update failed';
  } else if (statsFailing) {
    text = 'Prometheus unreachable';
  } else if (source) {
    text = `${source.mode === 'events' ? 'Live events' : 'Polling'}, ${source.intervalMs / MS_PER_S} s`;
  }
  const structure =
    source?.mode === 'events'
      ? 'Structure changes arrive live from rabbitmq_event_exchange; statistics are polled.'
      : sentence(source?.note ?? 'The topology is polled');
  let stats = '';
  if (source?.stats === 'prometheus') {
    stats = statsFailing
      ? ` Prometheus could not be read (${source.statsProblem}); the management API's stats are shown meanwhile.`
      : source.rates === 'prometheus'
        ? ' Counts and rates come from Prometheus.'
        : ' Counts come from Prometheus; it has rates only from RabbitMQ 4.0, so they come from the management API when it collects them.';
  }
  const tone = status === 'live' && statsFailing ? 'warn' : STATUS_TONE[status];
  return (
    <span className="topo__source" title={structure + stats}>
      <StatusDot tone={tone} pulse={status === 'connecting'} />
      {text}
    </span>
  );
}
