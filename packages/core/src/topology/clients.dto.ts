import type { ChannelDetail, Connection, Consumer } from '../management/resources.dto.js';
import type { ClientSummary } from './model.dto.js';

/**
 * The clients layer (docs/topology.md#clients): applications connected to the broker, grouped by
 * the name they give their connection, with the queues they consume from and – where the broker
 * keeps per-channel statistics – the exchanges they publish to.
 */
export interface ClientLayer {
  clients: Array<ClientSummary & { vhost: string; name: string }>;
  /** `prefetch`: the consumers' limits added up; 0 when one of them has none. */
  consumes: Array<{
    vhost: string;
    client: string;
    queue: string;
    consumers: number;
    prefetch: number;
  }>;
  publishes: Array<{ vhost: string; client: string; exchange: string; rate: number }>;
  /**
   * `detailed-rates-off`: the broker keeps no per-channel publish statistics
   * (`management.rates_mode` is not `detailed`), so publishers are not known.
   */
  publishers: 'shown' | 'detailed-rates-off';
  /** Publishing channels left unread: rabbit-ui reads at most a bounded number per refresh. */
  skippedChannels: number;
  /** The broker lists only the user's own connections – the `monitoring` tag is missing. */
  ownConnectionsOnly: boolean;
}

export interface ClientLayerInput {
  connections: readonly Connection[];
  consumers: readonly Consumer[];
  /** Details of the channels that publish, when `publishers` are shown. */
  channels: readonly ChannelDetail[];
  publishers: ClientLayer['publishers'];
  skippedChannels: number;
  ownConnectionsOnly: boolean;
}
