import { Boxes, Gauge, Mail, Network, ScrollText, Waypoints, type LucideIcon } from 'lucide-react';

export interface Section {
  id: string;
  index: string;
  label: string;
  icon: LucideIcon;
  /** Milestone that delivers it – shown until implemented. */
  planned?: { milestone: string; epic: number; summary: string; bullets: string[] };
}

export const SECTIONS: Section[] = [
  { id: 'overview', index: '01', label: 'Overview', icon: Gauge },
  {
    id: 'topology',
    index: '02',
    label: 'Topology',
    icon: Network,
    planned: {
      milestone: 'M1',
      epic: 2,
      summary: 'Exchanges, queues and bindings as a live node graph.',
      bullets: [
        'Dead-letter and alternate-exchange edges the stock UI never shows',
        'Focus mode, search and grouping for large vhosts',
        'Live rates on edges, problem highlighting',
        'Routing simulator: where does this routing key go?',
      ],
    },
  },
  {
    id: 'shovels',
    index: '03',
    label: 'Shovels',
    icon: Waypoints,
    planned: {
      milestone: 'M2',
      epic: 3,
      summary: 'Create, inspect and debug shovels without hand-crafting URIs.',
      bullets: [
        'URI builder with correct vhost encoding and TLS options',
        'Wizard with live pickers for queues and exchanges',
        'Pre-flight connectivity check before saving',
        'Termination reasons explained in plain language',
      ],
    },
  },
  {
    id: 'messages',
    index: '04',
    label: 'Messages',
    icon: Mail,
    planned: {
      milestone: 'M4',
      epic: 5,
      summary: 'Read and publish events with honest side-effect warnings.',
      bullets: [
        'Publisher with templates and routing preview',
        'Non-destructive stream reader',
        'Live tail of an exchange',
        'Dead-letter replay',
      ],
    },
  },
  {
    id: 'policies',
    index: '05',
    label: 'Policies',
    icon: ScrollText,
    planned: {
      milestone: 'M3',
      epic: 4,
      summary: 'Policies and operator policies with a live match preview.',
      bullets: [
        'See which objects a pattern matches and which policy wins',
        'Edit with known keys as fields',
      ],
    },
  },
];

export const CONNECTIONS_SECTION = {
  id: 'connections',
  index: '09',
  label: 'Connections',
  icon: Boxes,
};
