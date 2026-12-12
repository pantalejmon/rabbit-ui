import { useState, type CSSProperties, type ReactNode } from 'react';
import { envColor, isGuardedEnvironment } from '@platform/connections/environment';
import { useConnections } from '@platform/connections/queries';
import { CommandPalette } from './palette/CommandPalette';
import type { CommandSource } from './palette/commands';
import { usePaletteShortcut } from './palette/usePaletteShortcut';
import { useSettings } from './settings';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { Topbar } from './Topbar';
import { useCurrent } from './useCurrent';
import { useMediaQuery } from './useMediaQuery';

const NARROW_SCREEN = '(max-width: 760px)';

/** How the navigation rail is shown – for what a module puts into it. */
export interface RailState {
  collapsed: boolean;
  /** False on narrow screens, where the rail stays collapsed. */
  canExpand: boolean;
}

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
}) {
  const { railCollapsed } = useSettings();
  const narrow = useMediaQuery(NARROW_SCREEN);
  const { connId } = useCurrent();
  const connections = useConnections();
  const current = connections.data?.find((c) => c.id === connId);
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
        onClick={(e) => {
          e.preventDefault();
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
