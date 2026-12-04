import { ArrowRightLeft, Inbox } from 'lucide-react';
import { exchangeId, queueId } from '@rabbit-ui/core/topology/model';
import { brokerApi } from '@platform/api/broker.api';
import type { Command, CommandSource } from '@platform/shell/palette/commands';
import { sectionHref } from '@platform/shell/navigation';
import { FOCUS_PARAM } from './useFocusParam';

/** The topology page focused on one node – the same link the sidebar explorer uses. */
function focusHref(connId: string, vhost: string, nodeId: string): string {
  return `${sectionHref(connId, 'topology')}?${new URLSearchParams({ vhost, [FOCUS_PARAM]: nodeId })}`;
}

/** Queues and exchanges of the current vhost, each opening the graph focused on it. */
export const topologyCommands: CommandSource = {
  key: ({ connId, vhost }) => ['topology-objects', connId, vhost],
  enabled: ({ vhost }) => vhost !== undefined,
  load: async ({ connId, vhost = '' }) => {
    const [queues, exchanges] = await Promise.all([
      brokerApi.queues(connId, vhost),
      brokerApi.exchanges(connId, vhost),
    ]);
    const queueCommands: Command[] = queues.map((q) => ({
      id: `queue:${q.name}`,
      group: 'Queues',
      label: q.name,
      detail: q.type ?? 'classic',
      icon: Inbox,
      href: focusHref(connId, vhost, queueId(vhost, q.name)),
    }));
    const exchangeCommands: Command[] = exchanges
      // the default exchange cannot be bound to and is hidden on the graph by default
      .filter((x) => x.name !== '')
      .map((x) => ({
        id: `exchange:${x.name}`,
        group: 'Exchanges',
        label: x.name,
        detail: x.type,
        icon: ArrowRightLeft,
        href: focusHref(connId, vhost, exchangeId(vhost, x.name)),
      }));
    return [...queueCommands, ...exchangeCommands];
  },
};
