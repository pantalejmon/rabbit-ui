import {
  Boxes,
  FileJson,
  GitCompare,
  History,
  Gauge,
  Globe,
  Mail,
  Network,
  ScrollText,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';

export interface Section {
  id: string;
  label: string;
  icon: LucideIcon;
}

/** Sections of a connection, in menu order. */
export const BROKER_SECTIONS: readonly Section[] = [
  { id: 'overview', label: 'Overview', icon: Gauge },
  { id: 'topology', label: 'Topology', icon: Network },
  { id: 'messages', label: 'Messages', icon: Mail },
  { id: 'shovels', label: 'Shovels', icon: Waypoints },
  { id: 'federation', label: 'Federation', icon: Globe },
  { id: 'policies', label: 'Policies', icon: ScrollText },
  { id: 'definitions', label: 'Definitions', icon: FileJson },
  { id: 'compare', label: 'Compare', icon: GitCompare },
];

export const CONNECTIONS_SECTION: Section = {
  id: 'connections',
  label: 'Connections',
  icon: Boxes,
};

export const AUDIT_SECTION: Section = {
  id: 'audit',
  label: 'Audit log',
  icon: History,
};

export const DEFAULT_SECTION = 'overview';

export const REPOSITORY_URL = 'https://github.com/pantalejmon/rabbit-ui';

/** Link to a section of a connection. */
export function sectionHref(connId: string, sectionId: string): string {
  return `/c/${encodeURIComponent(connId)}/${sectionId}`;
}
