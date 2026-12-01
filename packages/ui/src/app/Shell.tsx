import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useRoute, useSearchParams } from 'wouter';
import { ExternalLink, Lock, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core';
import { api } from '../lib/api';
import { envColor, GITHUB } from '../lib/env';
import { fmtTime } from '../lib/format';
import { Dropdown } from '../components/Dropdown';
import { Led, Logo, Tag } from '../components/primitives';
import { CONNECTIONS_SECTION, SECTIONS } from './sections';
import { useSettings, type PollInterval } from './settings';

/** Current connection id + section from the URL (`/c/:conn/:section`). */
export function useCurrent() {
  const [, params] = useRoute<{ conn: string; section: string }>('/c/:conn/:section');
  const [search] = useSearchParams();
  return {
    connId: params?.conn,
    section: params?.section,
    vhost: search.get('vhost') ?? undefined,
  };
}

export function Shell({ children }: { children: ReactNode }) {
  const { railCollapsed, setRailCollapsed } = useSettings();
  const narrow = useMediaQuery('(max-width: 760px)');
  const { connId } = useCurrent();
  const connections = useQuery({ queryKey: ['connections'], queryFn: api.connections });
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity });
  const current = connections.data?.find((c) => c.id === connId);
  const collapsed = railCollapsed || narrow;
  const [location] = useLocation();
  const isActive = (id: string) =>
    id === 'connections'
      ? location.startsWith('/connections')
      : location.startsWith(`/c/${connId}/${id}`);

  return (
    <div
      className="shell"
      data-rail={collapsed ? 'collapsed' : 'expanded'}
      style={
        {
          '--env-color': current ? envColor(current.environment, current.color) : undefined,
        } as React.CSSProperties
      }
    >
      <div className="env-band" />
      <header className="topbar">
        <Link href="/" className="topbar__brand" aria-label="rabbit-ui home">
          <Logo />
          <span className="topbar__brand-text">
            rabbit-ui
            {meta.data && (
              <span className="faint" style={{ fontWeight: 400, fontSize: 11 }}>
                v{meta.data.version}
              </span>
            )}
          </span>
        </Link>
        <ConnectionSwitcher connections={connections.data ?? []} current={current} />
        {current && <VhostSwitcher connection={current} />}
        <div className="topbar__spacer" />
        {(meta.data?.readOnly || current?.readOnly) && (
          <div className="topbar__section topbar__section--end">
            <Tag tone="warn">
              <Lock size={10} /> read-only
            </Tag>
          </div>
        )}
        <div className="topbar__section topbar__section--end">
          <ThemeToggle />
          <a
            className="btn btn--ghost btn--icon"
            href={GITHUB}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub repository"
          >
            <ExternalLink size={15} />
          </a>
        </div>
      </header>

      <nav className="rail" aria-label="Sections">
        <div className="rail__group">
          <div className="rail__group-label label">Broker</div>
          {SECTIONS.map((s) => (
            <RailItem
              key={s.id}
              href={connId ? `/c/${connId}/${s.id}` : '/connections'}
              index={s.index}
              icon={<s.icon size={16} />}
              label={s.label}
              active={isActive(s.id)}
              tag={s.planned?.milestone}
              disabled={!connId}
            />
          ))}
        </div>
        <div className="rail__group">
          <div className="rail__group-label label">Workspace</div>
          <RailItem
            href="/connections"
            index={CONNECTIONS_SECTION.index}
            icon={<CONNECTIONS_SECTION.icon size={16} />}
            label={CONNECTIONS_SECTION.label}
            active={isActive('connections')}
          />
        </div>
        {!narrow && (
          <div className="rail__footer">
            <button
              className="btn btn--ghost btn--icon btn--sm"
              onClick={() => setRailCollapsed(!railCollapsed)}
              aria-label={railCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            >
              {railCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          </div>
        )}
      </nav>

      <main className="main">{children}</main>
      <StatusBar connection={current} />
    </div>
  );
}

function RailItem(props: {
  href: string;
  index: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  tag?: string | undefined;
  disabled?: boolean;
}) {
  return (
    <Link
      href={props.href}
      className="rail__item"
      aria-current={props.active ? 'page' : undefined}
      title={props.label}
      style={props.disabled ? { opacity: 0.5 } : undefined}
    >
      <span className="rail__index">{props.index}</span>
      <span className="rail__item-main">
        {props.icon}
        <span className="rail__item-text">{props.label}</span>
      </span>
      {props.tag ? <Tag>{props.tag}</Tag> : <span />}
    </Link>
  );
}

function ConnectionSwitcher({
  connections,
  current,
}: {
  connections: ConnectionSummary[];
  current: ConnectionSummary | undefined;
}) {
  const [, navigate] = useLocation();
  const { section } = useCurrent();
  return (
    <div className="topbar__section">
      <Dropdown
        label="Switch connection"
        menuLabel="Connections"
        leading={
          <span
            className="led"
            style={{ color: current ? envColor(current.environment, current.color) : undefined }}
          />
        }
        value={current?.name ?? 'No connection'}
        sub={current ? hostOf(current.managementUrl) : 'select a broker'}
        options={connections.map((c) => ({
          value: c.id,
          label: c.name,
          hint: `${hostOf(c.managementUrl)} · ${c.environment}`,
          marker: <span className="led" style={{ color: envColor(c.environment, c.color) }} />,
        }))}
        onSelect={(id) =>
          navigate(`/c/${id}/${section && section !== 'connections' ? section : 'overview'}`)
        }
        footer={(close) => (
          <button
            className="menu__item"
            onClick={() => {
              close();
              navigate('/connections?new=1');
            }}
          >
            <Plus size={12} />
            <span>Add connection…</span>
          </button>
        )}
      />
      {current && (
        <Tag
          className="env-tag"
          style={
            { '--env-color': envColor(current.environment, current.color) } as React.CSSProperties
          }
        >
          {current.environment}
        </Tag>
      )}
    </div>
  );
}

function VhostSwitcher({ connection }: { connection: ConnectionSummary }) {
  const vhosts = useQuery({
    queryKey: ['vhosts', connection.id],
    queryFn: () => api.vhosts(connection.id),
  });
  const { vhost } = useCurrent();
  const [, setSearch] = useSearchParams();
  return (
    <div className="topbar__section">
      <Dropdown
        label="Switch virtual host"
        menuLabel="Virtual hosts"
        value={<span className="mono">{vhost ?? 'all vhosts'}</span>}
        sub="vhost"
        options={[
          { value: '', label: <span className="mono">all vhosts</span>, marker: <span /> },
          ...(vhosts.data ?? []).map((v) => ({
            value: v.name,
            label: <span className="mono">{v.name}</span>,
            hint: `${v.messages ?? 0} msgs${v.default_queue_type ? ` · ${v.default_queue_type}` : ''}`,
            marker: <span />,
          })),
        ]}
        onSelect={(v) =>
          setSearch((p) => {
            if (v) p.set('vhost', v);
            else p.delete('vhost');
            return p;
          })
        }
      />
    </div>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useSettings();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      className="btn btn--ghost btn--icon"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
    >
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

const POLL_OPTIONS: PollInterval[] = [0, 2000, 5000, 10000, 30000];

function StatusBar({ connection }: { connection: ConnectionSummary | undefined }) {
  const { pollMs, setPollMs } = useSettings();
  const fetching = useIsFetching();
  const caps = useQuery({
    queryKey: ['capabilities', connection?.id],
    queryFn: () => api.capabilities(connection!.id),
    enabled: !!connection,
    retry: false,
  });
  const lastUpdate = useLastUpdate();

  const state = !connection
    ? 'idle'
    : caps.isError
      ? 'error'
      : caps.isSuccess
        ? 'connected'
        : 'connecting';
  const tone = { idle: 'off', error: 'err', connected: 'ok', connecting: 'warn' } as const;

  return (
    <footer className="statusbar">
      <div className="statusbar__cell">
        <Led tone={tone[state]} pulse={state === 'connecting'} />
        {state}
      </div>
      {caps.data && (
        <>
          <div className="statusbar__cell statusbar__cell--optional">
            {caps.data.broker.product} {caps.data.broker.version}
            {caps.data.broker.erlangVersion && (
              <span className="faint">· erl {caps.data.broker.erlangVersion}</span>
            )}
          </div>
          <div className="statusbar__cell statusbar__cell--optional">
            {caps.data.broker.clusterName}
          </div>
          <div className="statusbar__cell statusbar__cell--optional">
            {caps.data.user.name}
            <span className="faint">[{caps.data.user.tags.join(',') || 'no tags'}]</span>
          </div>
        </>
      )}
      <div className="statusbar__cell statusbar__cell--end">
        <span className="faint">poll</span>
        {POLL_OPTIONS.map((p) => (
          <button key={p} aria-pressed={pollMs === p} onClick={() => setPollMs(p)}>
            {p === 0 ? 'off' : `${p / 1000}s`}
          </button>
        ))}
      </div>
      <div className="statusbar__cell">
        <Led tone={fetching ? 'accent' : 'off'} />
        <span className="num">{lastUpdate ? fmtTime(lastUpdate) : '--:--:--'}</span>
      </div>
    </footer>
  );
}

/** Time of the most recent successful fetch across all queries. */
function useLastUpdate(): number {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    (cb) => cache.subscribe(cb),
    () => cache.getAll().reduce((max, q) => Math.max(max, q.state.dataUpdatedAt), 0),
  );
}

function hostOf(url: string) {
  try {
    return new URL(url.includes('://') ? url : `http://${url}`).host;
  } catch {
    return url;
  }
}

function useMediaQuery(q: string) {
  const [matches, setMatches] = useState(() => window.matchMedia?.(q).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setMatches(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return matches;
}
