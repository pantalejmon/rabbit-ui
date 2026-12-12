import { effectiveTags } from '@rabbit-ui/core/capabilities/capabilities.logic';
import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type { ChannelDetail } from '@rabbit-ui/core/management/resources.dto';
import { clientLayer } from '@rabbit-ui/core/topology/clients.logic';
import type { ClientLayer } from '@rabbit-ui/core/topology/clients.dto';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

/**
 * Publishers need one request per channel (`GET /channels/:name`), so only the busiest ones are
 * read on each refresh – a broker with thousands of publishing channels would otherwise take
 * thousands of requests (docs/topology.md#clients).
 */
export const MAX_PUBLISHER_CHANNELS = 100;

const CONNECTION_COLUMNS = ['name', 'vhost', 'user', 'peer_host', 'type', 'client_properties'];
const CHANNEL_COLUMNS = ['name', 'message_stats.publish'];

/** Reads the clients layer of a vhost: who is connected, what they consume and publish to. */
export class ClientLayerSource {
  constructor(private readonly registry: ConnectionRegistry) {}

  async read(caller: Caller, connId: string, vhost: string): Promise<ClientLayer> {
    const managementClient = this.registry.client(connId, caller);
    const [overview, capabilities, connections, consumers] = await Promise.all([
      managementClient.overview(),
      this.registry.capabilities(connId, caller),
      managementClient.connections(vhost, { columns: CONNECTION_COLUMNS }),
      managementClient.consumers(vhost),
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
    const publishing = (await managementClient.channels(vhost, { columns: CHANNEL_COLUMNS }))
      .filter((ch) => (ch.message_stats?.publish ?? 0) > 0)
      .sort(
        (leftChannel, rightChannel) =>
          (rightChannel.message_stats?.publish ?? 0) - (leftChannel.message_stats?.publish ?? 0),
      );
    const read = publishing.slice(0, MAX_PUBLISHER_CHANNELS);
    const details = await Promise.all(
      read.map((ch) =>
        managementClient.channel(ch.name).catch((error: unknown) => {
          // the channel closed between the list and the detail request
          if (isManagementApiError(error) && error.kind === 'not_found') {
            return undefined;
          }
          throw error;
        }),
      ),
    );
    return clientLayer({
      connections,
      consumers,
      channels: details.filter((detail): detail is ChannelDetail => detail !== undefined),
      publishers: 'shown',
      skippedChannels: publishing.length - read.length,
      ownConnectionsOnly,
    });
  }
}
