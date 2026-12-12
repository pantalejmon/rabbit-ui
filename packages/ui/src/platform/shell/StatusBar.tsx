import { fmtTime } from '@platform/format/format.util';
import { RequestsDrawer } from '@platform/requests/RequestsDrawer';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { POLL_INTERVALS } from './settings.constants';
import type { PollInterval } from './settings.dto';
import { useSettings } from './useSettings';
import type { JSX } from 'react';

type ConnectionState = 'none' | 'connecting' | 'connected' | 'unreachable';

const STATE_TONE: Record<ConnectionState, Tone> = {
  none: 'off',
  connecting: 'warn',
  connected: 'ok',
  unreachable: 'err',
};
const STATE_LABEL: Record<ConnectionState, string> = {
  none: 'No connection',
  connecting: 'Connecting',
  connected: 'Connected',
  unreachable: 'Unreachable',
};

export function StatusBar({
  connection,
}: {
  connection: ConnectionSummary | undefined;
}): JSX.Element {
  const caps = useCapabilities(connection?.id);
  const state: ConnectionState = !connection
    ? 'none'
    : caps.isError
      ? 'unreachable'
      : caps.isSuccess
        ? 'connected'
        : 'connecting';
  const broker = caps.data?.broker;
  const user = caps.data?.user;
  const [requestsOpen, setRequestsOpen] = useState(false);

  return (
    <footer className="statusbar">
      <span className="statusbar__item">
        <StatusDot tone={STATE_TONE[state]} pulse={state === 'connecting'} />
        {STATE_LABEL[state]}
      </span>
      {broker && (
        <span className="statusbar__item statusbar__optional">
          {broker.product} {broker.version}
          {broker.erlangVersion && <span className="text-3">Erlang {broker.erlangVersion}</span>}
        </span>
      )}
      {broker?.clusterName && (
        <span className="statusbar__item statusbar__optional">{broker.clusterName}</span>
      )}
      {user && (
        <span
          className="statusbar__item statusbar__optional"
          title={`Tags: ${user.tags.join(', ') || 'none'}`}
        >
          {user.name}
        </span>
      )}
      <span className="statusbar__spacer" />
      <button className="statusbar__button" onClick={() => setRequestsOpen(true)}>
        <Activity /> Requests
      </button>
      <RefreshControl />
      <LastUpdate />
      {requestsOpen && (
        <RequestsDrawer connectionId={connection?.id} onClose={() => setRequestsOpen(false)} />
      )}
    </footer>
  );
}

function RefreshControl() {
  const { pollMs, setPollMs } = useSettings();
  return (
    <label className="statusbar__item">
      Refresh
      <select
        value={pollMs}
        onChange={(event) => setPollMs(Number(event.target.value) as PollInterval)}
        aria-label="Refresh interval"
      >
        {POLL_INTERVALS.map((ms) => (
          <option key={ms} value={ms}>
            {ms === 0 ? 'Paused' : `${ms / 1000} s`}
          </option>
        ))}
      </select>
    </label>
  );
}

function LastUpdate() {
  const fetching = useIsFetching() > 0;
  const cache = useQueryClient().getQueryCache();
  // the most recent successful fetch across all queries
  const updatedAt = useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () => cache.getAll().reduce((latest, query) => Math.max(latest, query.state.dataUpdatedAt), 0),
  );
  return (
    <span className="statusbar__item num" title={fetching ? 'Refreshing' : 'Last update'}>
      <StatusDot tone={fetching ? 'info' : 'off'} />
      {updatedAt ? fmtTime(updatedAt) : 'Not loaded'}
    </span>
  );
}
