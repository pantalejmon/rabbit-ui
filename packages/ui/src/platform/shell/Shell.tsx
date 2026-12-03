import type { CSSProperties, ReactNode } from 'react';
import { envColor, isGuardedEnvironment } from '@platform/connections/environment';
import { useConnections } from '@platform/connections/queries';
import { useSettings } from './settings';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { Topbar } from './Topbar';
import { useCurrent } from './useCurrent';
import { useMediaQuery } from './useMediaQuery';

const NARROW_SCREEN = '(max-width: 760px)';

export function Shell({ children }: { children: ReactNode }) {
  const { railCollapsed } = useSettings();
  const narrow = useMediaQuery(NARROW_SCREEN);
  const { connId } = useCurrent();
  const connections = useConnections();
  const current = connections.data?.find((c) => c.id === connId);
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
      <Sidebar connId={connId} canCollapse={!narrow} />
      <Topbar current={current} />
      <main className="main">{children}</main>
      <StatusBar connection={current} />
    </div>
  );
}
