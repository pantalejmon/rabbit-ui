import { Database, Moon, PanelLeft, Plug, Sun } from 'lucide-react';
import { useMemo } from 'react';
import { useConnections } from '@platform/connections/useConnections';
import { useVhosts } from '@platform/connections/useVhosts';
import {
  AUDIT_SECTION,
  BROKER_SECTIONS,
  CONNECTIONS_SECTION,
  DEFAULT_SECTION,
  sectionHref,
} from '../navigation.logic';
import { useCurrent } from '../useCurrent';
import { useSettings } from '../useSettings';
import type { Command } from './commands.dto';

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
        ? BROKER_SECTIONS.map((section) => ({
            id: `go:${section.id}`,
            group: 'Go to',
            label: section.label,
            icon: section.icon,
            href: withVhost(sectionHref(connId, section.id), vhost),
          }))
        : []),
      ...[CONNECTIONS_SECTION, AUDIT_SECTION].map((section) => ({
        id: `go:${section.id}`,
        group: 'Go to',
        label: section.label,
        icon: section.icon,
        href: `/${section.id}`,
      })),
    ];
    const otherConnections: Command[] = (connections.data ?? [])
      .filter((connection) => connection.id !== connId)
      .map((connection) => ({
        id: `connection:${connection.id}`,
        group: 'Connections',
        label: connection.name,
        detail: connection.environment,
        icon: Plug,
        href: sectionHref(connection.id, here),
      }));
    const otherVhosts: Command[] = connId
      ? (vhosts.data ?? [])
          .filter((candidate) => candidate.name !== vhost)
          .map((vhost) => ({
            id: `vhost:${vhost.name}`,
            group: 'Virtual hosts',
            label: vhost.name,
            icon: Database,
            href: withVhost(sectionHref(connId, here), vhost.name),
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
