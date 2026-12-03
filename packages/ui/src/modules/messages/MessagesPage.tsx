import { useSearchParams } from 'wouter';
import { PageHeader } from '@platform/ui/PageHeader';
import { useRequiredVhost } from '@platform/shell/useRequiredVhost';
import { PeekPanel } from './peek/PeekPanel';
import { PublishPanel } from './publish/PublishPanel';
import './messages.css';

const TABS = [
  { id: 'publish', label: 'Publish' },
  { id: 'peek', label: 'Peek' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/**
 * Publishing and reading messages in one vhost. `?tab=`, `?exchange=` and
 * `?queue=` let other pages (topology details) open it pre-filled.
 */
export function MessagesPage({ connId }: { connId: string }) {
  const vhost = useRequiredVhost(connId);
  const [search, setSearch] = useSearchParams();
  const tab: Tab = search.get('tab') === 'peek' ? 'peek' : 'publish';
  const selectTab = (next: Tab) =>
    setSearch((params) => {
      params.set('tab', next);
      return params;
    });

  return (
    <div className="page">
      <PageHeader
        title="Messages"
        description="Publish test messages and look into queues. Both go through the management API and change the broker – each action says how."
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
      {vhost &&
        (tab === 'publish' ? (
          <PublishPanel
            key={`${connId}\0${vhost}`}
            connId={connId}
            vhost={vhost}
            initialExchange={search.get('exchange') ?? undefined}
          />
        ) : (
          <PeekPanel
            key={`${connId}\0${vhost}`}
            connId={connId}
            vhost={vhost}
            initialQueue={search.get('queue') ?? undefined}
          />
        ))}
    </div>
  );
}
