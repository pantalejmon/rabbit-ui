import { ArrowRightLeft, Inbox } from 'lucide-react';
import { brokerApi } from '@platform/api/broker.api';
import { naturalCompare } from '@platform/format/format.util';
import { focusHref } from './useFocusParam';
import type { Command, CommandSource } from '@platform/shell/palette/commands.dto';

/** Queues and exchanges of the current vhost, each opening the graph focused on it. */
export const topologyCommands: CommandSource = {
  key: ({ connId, vhost }): (string | undefined)[] => ['topology-objects', connId, vhost],
  enabled: ({ vhost }): boolean => vhost !== undefined,
  load: async ({ connId, vhost = '' }): Promise<Command[]> => {
    const [queues, exchanges] = await Promise.all([
      brokerApi.queues(connId, vhost),
      brokerApi.exchanges(connId, vhost),
    ]);
    const queueCommands: Command[] = [...queues]
      .sort((leftQueue, rightQueue) => naturalCompare(leftQueue.name, rightQueue.name))
      .map((queue) => ({
        id: `queue:${queue.name}`,
        group: 'Queues',
        label: queue.name,
        detail: queue.type ?? 'classic',
        icon: Inbox,
        href: focusHref(connId, vhost, 'queue', queue.name),
      }));
    const exchangeCommands: Command[] = [...exchanges]
      .sort((leftExchange, rightExchange) => naturalCompare(leftExchange.name, rightExchange.name))
      // the default exchange cannot be bound to and is hidden on the graph by default
      .filter((exchange) => exchange.name !== '')
      .map((exchange) => ({
        id: `exchange:${exchange.name}`,
        group: 'Exchanges',
        label: exchange.name,
        detail: exchange.type,
        icon: ArrowRightLeft,
        href: focusHref(connId, vhost, 'exchange', exchange.name),
      }));
    return [...queueCommands, ...exchangeCommands];
  },
};
