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

const TABS = [
  { id: 'publish', label: 'Publish' },
  { id: 'peek', label: 'Peek' },
  { id: 'stream', label: 'Read stream' },
  { id: 'tail', label: 'Live tail' },
  { id: 'move', label: 'Move' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const isTab = (value: string | null): value is Tab => TABS.some((t) => t.id === value);

/**
 * Publishing and reading messages in one vhost. `?tab=`, `?exchange=` and
 * `?queue=` let other pages (topology details) open it pre-filled.
 */
export function MessagesPage({ connId }: { connId: string }) {
  const vhost = useRequiredVhost(connId);
  const [search, setSearch] = useSearchParams();
  const requested = search.get('tab');
  const tab: Tab = isTab(requested) ? requested : 'publish';
  const exchange = search.get('exchange') ?? undefined;
  const queue = search.get('queue') ?? undefined;
  // tabs stay mounted once opened, so a peek result or a draft survives a look at another tool
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(() => new Set([tab]));
  const selectTab = (next: Tab) => {
    setVisited((v) => new Set([...v, next]));
    setSearch((params) => {
      params.set('tab', next);
      return params;
    });
  };
  const mounted = TABS.filter((t) => t.id === tab || visited.has(t.id));

  return (
    <div className="page">
      <PageHeader
        title="Messages"
        description="Publish test messages, look into queues and streams, watch an exchange and move messages. Each tool says what it changes on the broker."
        actions={
          <div className="segmented" role="tablist" aria-label="Message tool">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                aria-pressed={tab === t.id}
                onClick={() => selectTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />
      {vhost && (
        <Fragment key={`${connId}\0${vhost}`}>
          {mounted.map((t) =>
            // the live tail stops when its tab is left: it holds a queue on the broker
            t.id === 'tail' && tab !== 'tail' ? null : (
              <div key={t.id} role="tabpanel" hidden={t.id !== tab}>
                <TabPanel
                  tab={t.id}
                  connId={connId}
                  vhost={vhost}
                  exchange={exchange}
                  queue={queue}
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
}: {
  tab: Tab;
  connId: string;
  vhost: string;
  exchange: string | undefined;
  queue: string | undefined;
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
      return <MovePanel connId={connId} vhost={vhost} initialQueue={queue} />;
  }
}
