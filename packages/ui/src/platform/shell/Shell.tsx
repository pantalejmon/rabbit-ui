import { envColor, isGuardedEnvironment } from '@platform/connections/environment.logic';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useConnections } from '@platform/connections/useConnections';
import { CommandPalette } from './palette/CommandPalette';
import type { CommandSource } from './palette/commands.dto';
import { usePaletteShortcut } from './palette/usePaletteShortcut';
import type { RailState } from './shell.dto';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { Topbar } from './Topbar';
import { useCurrent } from './useCurrent';
import { useMediaQuery } from './useMediaQuery';
import { useSettings } from './useSettings';
import type { JSX } from 'react';

const NARROW_SCREEN = '(max-width: 760px)';

export function Shell({
  children,
  railExtra,
  commandSources = [],
}: {
  children: ReactNode;
  /** Rendered in the rail below the connection's sections (the topology explorer). */
  railExtra?: (rail: RailState) => ReactNode;
  /** What modules add to the command palette – their queues, shovels, … */
  commandSources?: readonly CommandSource[];
}): JSX.Element {
  const { railCollapsed } = useSettings();
  const narrow = useMediaQuery(NARROW_SCREEN);
  const { connId } = useCurrent();
  const connections = useConnections();
  const current = connections.data?.find((connection) => connection.id === connId);
  const [paletteOpen, setPaletteOpen] = useState(false);
  usePaletteShortcut(() => setPaletteOpen((open) => !open));
  // a coloured band along the top marks connections where a mistake hurts
  const band =
    current && isGuardedEnvironment(current.environment)
      ? envColor(current.environment, current.color)
      : undefined;

  return (
    <div
      className="shell"
      data-rail={railCollapsed || narrow ? 'collapsed' : 'expanded'}
      style={{ '--env-band': band } as CSSProperties}
    >
      {/* ~26 Tab stops of navigation come before the page (#135) */}
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <Sidebar
        connId={connId}
        canCollapse={!narrow}
        extra={
          connId
            ? railExtra?.({ collapsed: railCollapsed || narrow, canExpand: !narrow })
            : undefined
        }
      />
      <Topbar current={current} onOpenPalette={() => setPaletteOpen(true)} />
      <main className="main" id="main" tabIndex={-1}>
        {children}
      </main>
      <StatusBar connection={current} />
      {paletteOpen && (
        <CommandPalette sources={commandSources} onClose={() => setPaletteOpen(false)} />
      )}
    </div>
  );
}
