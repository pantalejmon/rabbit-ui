import { ArrowRightLeft, Inbox } from 'lucide-react';
import { brokerApi } from '@platform/api/broker.api';
import { naturalCompare } from '@platform/format/format.util';
import { focusHref } from './useFocusParam';
import type { Command, CommandSource } from '@platform/shell/palette/commands.dto';

/** Queues and exchanges of the current vhost, each opening the graph focused on it. */
export const topologyCommands: CommandSource = {
  key: ({ connId, vhost }) => ['topology-objects', connId, vhost],
  enabled: ({ vhost }) => vhost !== undefined,
  load: async ({ connId, vhost = '' }) => {
    const [queues, exchanges] = await Promise.all([
      brokerApi.queues(connId, vhost),
      brokerApi.exchanges(connId, vhost),
    ]);
    const queueCommands: Command[] = [...queues]
      .sort((a, b) => naturalCompare(a.name, b.name))
      .map((q) => ({
        id: `queue:${q.name}`,
        group: 'Queues',
        label: q.name,
        detail: q.type ?? 'classic',
        icon: Inbox,
        href: focusHref(connId, vhost, 'queue', q.name),
      }));
    const exchangeCommands: Command[] = [...exchanges]
      .sort((a, b) => naturalCompare(a.name, b.name))
      // the default exchange cannot be bound to and is hidden on the graph by default
      .filter((x) => x.name !== '')
      .map((x) => ({
        id: `exchange:${x.name}`,
        group: 'Exchanges',
        label: x.name,
        detail: x.type,
        icon: ArrowRightLeft,
        href: focusHref(connId, vhost, 'exchange', x.name),
      }));
    return [...queueCommands, ...exchangeCommands];
  },
};
