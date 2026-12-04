import { effectiveTags } from '@rabbit-ui/core/capabilities/capabilities';
import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type { ChannelDetail } from '@rabbit-ui/core/management/resources';
import { clientLayer, type ClientLayer } from '@rabbit-ui/core/topology/clients';
import type { Caller } from '../../platform/auth/caller.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

/**
 * Publishers need one request per channel (`GET /channels/:name`), so only the busiest ones are
 * read on each refresh – a broker with thousands of publishing channels would otherwise take
 * thousands of requests (docs/topology.md#clients).
 */
export const MAX_PUBLISHER_CHANNELS = 100;

const CONNECTION_COLUMNS = ['name', 'vhost', 'user', 'peer_host', 'type', 'client_properties'];
const CHANNEL_COLUMNS = ['name', 'message_stats.publish'];

/** The clients layer of one vhost: who is connected, what they consume and publish to. */
export async function fetchClientLayer(
  registry: ConnectionRegistry,
  caller: Caller,
  connId: string,
  vhost: string,
): Promise<ClientLayer> {
  const c = registry.client(connId, caller);
  const [overview, capabilities, connections, consumers] = await Promise.all([
    c.overview(),
    registry.capabilities(connId, caller),
    c.connections(vhost, { columns: CONNECTION_COLUMNS }),
    c.consumers(vhost),
  ]);
  // without `monitoring` the broker lists only the user's own connections, channels and consumers
  const ownConnectionsOnly = !effectiveTags(capabilities.user.tags).has('monitoring');
  if (overview.rates_mode !== 'detailed') {
    return clientLayer({
      connections,
      consumers,
      channels: [],
      publishers: 'detailed-rates-off',
      skippedChannels: 0,
      ownConnectionsOnly,
    });
  }
  const publishing = (await c.channels(vhost, { columns: CHANNEL_COLUMNS }))
    .filter((ch) => (ch.message_stats?.publish ?? 0) > 0)
    .sort((a, b) => (b.message_stats?.publish ?? 0) - (a.message_stats?.publish ?? 0));
  const read = publishing.slice(0, MAX_PUBLISHER_CHANNELS);
  const details = await Promise.all(
    read.map((ch) =>
      c.channel(ch.name).catch((e: unknown) => {
        // the channel closed between the list and the detail request
        if (isManagementApiError(e) && e.kind === 'not_found') {
          return undefined;
        }
        throw e;
      }),
    ),
  );
  return clientLayer({
    connections,
    consumers,
    channels: details.filter((d): d is ChannelDetail => d !== undefined),
    publishers: 'shown',
    skippedChannels: publishing.length - read.length,
    ownConnectionsOnly,
  });
}
