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
  const selectTab = (next: Tab) =>
    setSearch((params) => {
      params.set('tab', next);
      return params;
    });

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
        <TabPanel
          key={`${connId}\0${vhost}\0${tab}`}
          tab={tab}
          connId={connId}
          vhost={vhost}
          exchange={exchange}
          queue={queue}
        />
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
