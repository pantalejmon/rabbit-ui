import { useLocation, useSearchParams } from 'wouter';
import { Lock, Moon, Plus, Search, Sun } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { UserMenu } from '@platform/auth/UserMenu';
import { EnvironmentBadge } from '@platform/connections/EnvironmentBadge';
import { envColor } from '@platform/connections/environment';
import { useConnections, useMeta, useVhosts } from '@platform/connections/queries';
import { fmtInt } from '@platform/format/format';
import { Badge } from '@platform/ui/Badge';
import { Dropdown } from '@platform/ui/Dropdown';
import { DEFAULT_SECTION, sectionHref } from './navigation';
import { PALETTE_MODIFIER } from './palette/usePaletteShortcut';
import { useSettings } from './settings';
import { WindowControls } from './WindowControls';
import { useCurrent } from './useCurrent';

export function Topbar({
  current,
  onOpenPalette,
}: {
  current: ConnectionSummary | undefined;
  onOpenPalette: () => void;
}) {
  const meta = useMeta();
  const readOnly = meta.data?.readOnly || current?.readOnly;
  return (
    <header className="topbar">
      <div className="topbar__start">
        <ConnectionSwitcher current={current} />
        {current && (
          <>
            <div className="topbar__divider" />
            <VhostSwitcher connId={current.id} />
          </>
        )}
      </div>
      <button
        className="topbar__search"
        onClick={onOpenPalette}
        title="Jump to a queue, exchange, shovel, page, connection or vhost"
      >
        <Search size={14} aria-hidden />
        <span className="topbar__search-text">Go to a queue, exchange, shovel or page</span>
        <kbd>{PALETTE_MODIFIER} K</kbd>
      </button>
      <div className="topbar__end">
        {readOnly && (
          <Badge
            tone="warn"
            title={
              meta.data?.readOnly
                ? 'This rabbit-ui server is read-only'
                : 'This connection is read-only'
            }
          >
            <Lock size={12} /> Read-only
          </Badge>
        )}
        <UserMenu />
        <ThemeToggle />
        <WindowControls />
      </div>
    </header>
  );
}

function ConnectionSwitcher({ current }: { current: ConnectionSummary | undefined }) {
  const connections = useConnections();
  const [, navigate] = useLocation();
  const { section } = useCurrent();
  return (
    <>
      <Dropdown
        label="Switch connection"
        menuLabel="Connections"
        leading={current && <EnvDot connection={current} />}
        value={current?.name ?? 'No connection'}
        sub={current ? hostOf(current.managementUrl) : 'Select a broker'}
        selected={current?.id}
        options={(connections.data ?? []).map((c) => ({
          value: c.id,
          text: `${c.name} ${hostOf(c.managementUrl)} ${c.environment}`,
          label: c.name,
          hint: `${hostOf(c.managementUrl)} · ${c.environment}`,
          marker: <EnvDot connection={c} />,
        }))}
        onSelect={(id) => navigate(sectionHref(id, section ?? DEFAULT_SECTION))}
        footer={(close) => (
          <button
            className="menu__item"
            onClick={() => {
              close();
              navigate('/connections?new=1');
            }}
          >
            <Plus size={14} />
            <span>Add connection</span>
          </button>
        )}
      />
      {current && <EnvironmentBadge connection={current} />}
    </>
  );
}

function EnvDot({ connection }: { connection: ConnectionSummary }) {
  return (
    <span
      className="env-dot"
      style={{ background: envColor(connection.environment, connection.color) }}
      aria-hidden
    />
  );
}

function VhostSwitcher({ connId }: { connId: string }) {
  const vhosts = useVhosts(connId);
  const { vhost } = useCurrent();
  const [, setSearch] = useSearchParams();
  return (
    <Dropdown
      label="Switch virtual host"
      menuLabel="Virtual hosts"
      value={vhost ?? 'All virtual hosts'}
      sub="Virtual host"
      selected={vhost ?? ''}
      options={[
        { value: '', text: 'All virtual hosts', label: 'All virtual hosts' },
        ...(vhosts.data ?? []).map((v) => ({
          value: v.name,
          label: <span className="mono">{v.name}</span>,
          hint: `${fmtInt(v.messages ?? 0)} messages${v.default_queue_type ? ` · ${v.default_queue_type} queues` : ''}`,
        })),
      ]}
      onSelect={(selected) =>
        setSearch((params) => {
          if (selected) {
            params.set('vhost', selected);
          } else {
            params.delete('vhost');
          }
          return params;
        })
      }
    />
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
      title={`Switch to ${next} theme`}
    >
      {theme === 'dark' ? <Sun /> : <Moon />}
    </button>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url.includes('://') ? url : `http://${url}`).host;
  } catch {
    // not a URL – show it as typed
    return url;
  }
}
