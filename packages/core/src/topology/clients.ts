import type { ChannelDetail, Connection, Consumer } from '../management/resources.js';
import {
  clientId,
  exchangeId,
  queueId,
  type ClientSummary,
  type Topology,
  type TopologyEdge,
  type TopologyNode,
} from './model.js';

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

/** A broker-side peer host of a direct connection (shovels, federation). */
const NO_PEER = 'undefined';

interface Peer {
  vhost: string;
  user?: string | undefined;
  host?: string | undefined;
}

/** "billing-worker", or "admin from 10.0.0.7" for a client that set no `connection_name`. */
function nameOf(connection: Connection | undefined, peer: Peer): { name: string; named: boolean } {
  const given = connection?.client_properties?.connection_name;
  if (typeof given === 'string' && given.trim() !== '') {
    return { name: given.trim(), named: true };
  }
  return {
    name: `${peer.user ?? 'unknown user'} from ${peer.host ?? 'unknown host'}`,
    named: false,
  };
}

const addUnique = (list: string[], value: string | undefined) => {
  if (value && !list.includes(value)) {
    list.push(value);
  }
};

export function clientLayer(input: ClientLayerInput): ClientLayer {
  const clients = new Map<string, ClientLayer['clients'][number]>();
  const network = new Map(
    input.connections
      .filter((connection) => connection.type !== 'direct')
      .map((connection) => [connection.name, connection]),
  );

  /** The client a connection belongs to, created on first sight; undefined for direct ones. */
  const clientOf = (connectionName: string | undefined, peer: Peer) => {
    const connection = connectionName === undefined ? undefined : network.get(connectionName);
    if (!connection && (peer.host === undefined || peer.host === NO_PEER)) {
      return undefined;
    }
    const { name, named } = nameOf(connection, peer);
    const key = clientId(peer.vhost, name);
    let client = clients.get(key);
    if (!client) {
      client = {
        vhost: peer.vhost,
        name,
        named,
        connections: 0,
        users: [],
        hosts: [],
        products: [],
      };
      clients.set(key, client);
    }
    return client;
  };

  for (const connection of network.values()) {
    const client = clientOf(connection.name, {
      vhost: connection.vhost,
      user: connection.user,
      host: connection.peer_host,
    });
    if (client) {
      client.connections += 1;
      addUnique(client.users, connection.user);
      addUnique(client.hosts, connection.peer_host);
      const product = connection.client_properties?.product;
      const version = connection.client_properties?.version;
      addUnique(
        client.products,
        typeof product === 'string'
          ? `${product}${typeof version === 'string' ? ` ${version}` : ''}`
          : undefined,
      );
    }
  }

  const consumes = new Map<string, ClientLayer['consumes'][number]>();
  for (const consumer of input.consumers) {
    const channelDetails = consumer.channel_details;
    const vhost = consumer.queue.vhost;
    const client = clientOf(channelDetails.connection_name, {
      vhost,
      user: channelDetails.user,
      host: channelDetails.peer_host,
    });
    if (!client) {
      continue;
    }
    const key = JSON.stringify([vhost, client.name, consumer.queue.name]);
    const edge = consumes.get(key) ?? {
      vhost,
      client: client.name,
      queue: consumer.queue.name,
      consumers: 0,
      prefetch: 0,
    };
    // a consumer without a prefetch limit makes the whole edge unlimited (0)
    const unlimited = consumer.prefetch_count === 0 || (edge.consumers > 0 && edge.prefetch === 0);
    edge.prefetch = unlimited ? 0 : edge.prefetch + consumer.prefetch_count;
    edge.consumers += 1;
    consumes.set(key, edge);
  }

  const publishes = new Map<string, ClientLayer['publishes'][number]>();
  for (const channel of input.channels) {
    const connectionDetails = channel.connection_details;
    const client = clientOf(connectionDetails?.name, {
      vhost: channel.vhost,
      user: channel.user,
      host: connectionDetails?.peer_host,
    });
    if (!client) {
      continue;
    }
    for (const publish of channel.publishes ?? []) {
      const key = JSON.stringify([client.vhost, client.name, publish.exchange.name]);
      const edge = publishes.get(key) ?? {
        vhost: client.vhost,
        client: client.name,
        exchange: publish.exchange.name,
        rate: 0,
      };
      edge.rate += publish.stats?.publish_details?.rate ?? 0;
      publishes.set(key, edge);
    }
  }

  return {
    clients: [...clients.values()].sort((leftItem, rightItem) =>
      leftItem.name.localeCompare(rightItem.name),
    ),
    consumes: [...consumes.values()],
    publishes: [...publishes.values()],
    publishers: input.publishers,
    skippedChannels: input.skippedChannels,
    ownConnectionsOnly: input.ownConnectionsOnly,
  };
}

/**
 * The topology with the clients layer drawn in: a node per client and edges in message-flow
 * direction – client → exchange for publishing, queue → client for consuming. Edges to objects
 * outside the topology (another vhost, filtered out by the server) are left out.
 */
export function withClients(topology: Topology, layer: ClientLayer): Topology {
  const ids = new Set(topology.nodes.map((node) => node.id));
  const inScope = (vhost: string) => topology.vhost === null || topology.vhost === vhost;
  const nodes: TopologyNode[] = layer.clients
    .filter((client) => inScope(client.vhost))
    .map(({ vhost, name, ...client }) => ({
      id: clientId(vhost, name),
      kind: 'client',
      vhost,
      name,
      type: 'client',
      durable: false,
      autoDelete: false,
      arguments: {},
      effectivePolicy: {},
      builtin: false,
      client,
    }));
  const edges: TopologyEdge[] = [];
  for (const consume of layer.consumes) {
    const source = queueId(consume.vhost, consume.queue);
    const target = clientId(consume.vhost, consume.client);
    if (inScope(consume.vhost) && ids.has(source)) {
      edges.push({
        id: `consume:${source}->${target}`,
        kind: 'consume',
        source,
        target,
        consumers: consume.consumers,
        prefetch: consume.prefetch,
      });
    }
  }
  for (const publish of layer.publishes) {
    const source = clientId(publish.vhost, publish.client);
    const target = exchangeId(publish.vhost, publish.exchange);
    if (inScope(publish.vhost) && ids.has(target)) {
      edges.push({
        id: `publish:${source}->${target}`,
        kind: 'publish',
        source,
        target,
        publishRate: publish.rate,
      });
    }
  }
  return {
    ...topology,
    nodes: [...topology.nodes, ...nodes],
    edges: [...topology.edges, ...edges],
  };
}
