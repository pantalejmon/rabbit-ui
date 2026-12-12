import { Fragment, useState } from 'react';
import { useSearchParams } from 'wouter';
import { PageHeader } from '@platform/ui/PageHeader';
import { useRequiredVhost } from '@platform/shell/useRequiredVhost';
import { MovePanel } from './move/MovePanel';
import { PeekPanel } from './peek/PeekPanel';
import { PublishPanel } from './publish/PublishPanel';
import { StreamPanel } from './stream/StreamPanel';
import { TailPanel } from './tail/TailPanel';
import './messages.css';
import type { JSX } from 'react';

const TABS = [
  { id: 'publish', label: 'Publish' },
  { id: 'peek', label: 'Peek' },
  { id: 'stream', label: 'Read stream' },
  { id: 'tail', label: 'Live tail' },
  { id: 'move', label: 'Move' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const isTab = (value: string | null): value is Tab => TABS.some((tab) => tab.id === value);

/** What a link pre-fills in a tool – a change opens that tool afresh with it. */
function linkedTo(
  tab: Tab,
  params: { queue: string | undefined; exchange: string | undefined; to: string | undefined },
): string {
  switch (tab) {
    case 'publish':
    case 'tail':
      return params.exchange ?? '';
    case 'move':
      return `${params.queue ?? ''}\0${params.to ?? ''}`;
    case 'peek':
    case 'stream':
      return params.queue ?? '';
  }
}

/**
 * Publishing and reading messages in one vhost. `?tab=`, `?exchange=` and
 * `?queue=` let other pages (topology details) open it pre-filled.
 */
export function MessagesPage({ connId }: { connId: string }): JSX.Element {
  const vhost = useRequiredVhost(connId);
  const [search, setSearch] = useSearchParams();
  const requested = search.get('tab');
  const tab: Tab = isTab(requested) ? requested : 'publish';
  const exchange = search.get('exchange') ?? undefined;
  const queue = search.get('queue') ?? undefined;
  const to = search.get('to') ?? undefined;
  // tabs stay mounted once opened, so a peek result or a draft survives a look at another tool
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(() => new Set([tab]));
  const selectTab = (next: Tab) => {
    setVisited((previous) => new Set([...previous, next]));
    setSearch((params) => {
      params.set('tab', next);
      return params;
    });
  };
  const mounted = TABS.filter((option) => option.id === tab || visited.has(option.id));

  return (
    <div className="page">
      <PageHeader
        title="Messages"
        description="Publish test messages, look into queues and streams, watch an exchange and move messages. Each tool says what it changes on the broker."
        actions={
          <div className="segmented" role="tablist" aria-label="Message tool">
            {TABS.map((option) => (
              <button
                key={option.id}
                role="tab"
                aria-selected={tab === option.id}
                aria-pressed={tab === option.id}
                onClick={() => selectTab(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      />
      {vhost && (
        <Fragment key={`${connId}\0${vhost}`}>
          {mounted.map((option) =>
            // the live tail stops when its tab is left: it holds a queue on the broker
            option.id === 'tail' && tab !== 'tail' ? null : (
              // a link that names another object (?queue=, ?to=, ?exchange=) opens the tool afresh
              <div
                key={`${option.id}\0${linkedTo(option.id, { queue, exchange, to })}`}
                role="tabpanel"
                hidden={option.id !== tab}
              >
                <TabPanel
                  tab={option.id}
                  connId={connId}
                  vhost={vhost}
                  exchange={exchange}
                  queue={queue}
                  to={to}
                />
              </div>
            ),
          )}
        </Fragment>
      )}
    </div>
  );
}

function TabPanel({
  tab,
  connId,
  vhost,
  exchange,
  queue,
  to,
}: {
  tab: Tab;
  connId: string;
  vhost: string;
  exchange: string | undefined;
  queue: string | undefined;
  to: string | undefined;
}) {
  switch (tab) {
    case 'publish':
      return <PublishPanel connId={connId} vhost={vhost} initialExchange={exchange} />;
    case 'peek':
      return <PeekPanel connId={connId} vhost={vhost} initialQueue={queue} />;
    case 'stream':
      return <StreamPanel connId={connId} vhost={vhost} initialQueue={queue} />;
    case 'tail':
      return <TailPanel connId={connId} vhost={vhost} initialExchange={exchange} />;
    case 'move':
      return (
        <MovePanel connId={connId} vhost={vhost} initialQueue={queue} initialDestination={to} />
      );
  }
}
