import { useMemo } from 'react';
import { Database, Moon, PanelLeft, Plug, Sun } from 'lucide-react';
import { useConnections, useVhosts } from '@platform/connections/queries';
import {
  AUDIT_SECTION,
  BROKER_SECTIONS,
  CONNECTIONS_SECTION,
  DEFAULT_SECTION,
  sectionHref,
} from '../navigation';
import { useSettings } from '../settings';
import { useCurrent } from '../useCurrent';
import type { Command } from './commands';

/** `href` with the vhost kept, so switching section does not lose it. */
function withVhost(href: string, vhost: string | undefined): string {
  return vhost === undefined ? href : `${href}?${new URLSearchParams({ vhost })}`;
}

/** What the shell itself offers: sections, connections, vhosts and the view settings. */
export function useBuiltinCommands(): Command[] {
  const { connId, section, vhost } = useCurrent();
  const connections = useConnections();
  const vhosts = useVhosts(connId);
  const { theme, setTheme, railCollapsed, setRailCollapsed } = useSettings();
  const here = section ?? DEFAULT_SECTION;

  return useMemo(() => {
    const sections: Command[] = [
      ...(connId
        ? BROKER_SECTIONS.map((s) => ({
            id: `go:${s.id}`,
            group: 'Go to',
            label: s.label,
            icon: s.icon,
            href: withVhost(sectionHref(connId, s.id), vhost),
          }))
        : []),
      ...[CONNECTIONS_SECTION, AUDIT_SECTION].map((s) => ({
        id: `go:${s.id}`,
        group: 'Go to',
        label: s.label,
        icon: s.icon,
        href: `/${s.id}`,
      })),
    ];
    const otherConnections: Command[] = (connections.data ?? [])
      .filter((c) => c.id !== connId)
      .map((c) => ({
        id: `connection:${c.id}`,
        group: 'Connections',
        label: c.name,
        detail: c.environment,
        icon: Plug,
        href: sectionHref(c.id, here),
      }));
    const otherVhosts: Command[] = connId
      ? (vhosts.data ?? [])
          .filter((v) => v.name !== vhost)
          .map((v) => ({
            id: `vhost:${v.name}`,
            group: 'Virtual hosts',
            label: v.name,
            icon: Database,
            href: withVhost(sectionHref(connId, here), v.name),
          }))
      : [];
    const next = theme === 'dark' ? 'light' : 'dark';
    const actions: Command[] = [
      {
        id: 'action:theme',
        group: 'Actions',
        label: `Switch to ${next} theme`,
        icon: theme === 'dark' ? Sun : Moon,
        perform: () => setTheme(next),
      },
      {
        id: 'action:rail',
        group: 'Actions',
        label: railCollapsed ? 'Expand navigation' : 'Collapse navigation',
        icon: PanelLeft,
        perform: () => setRailCollapsed(!railCollapsed),
      },
    ];
    return [...sections, ...otherConnections, ...otherVhosts, ...actions];
  }, [
    connId,
    vhost,
    here,
    connections.data,
    vhosts.data,
    theme,
    setTheme,
    railCollapsed,
    setRailCollapsed,
  ]);
}
