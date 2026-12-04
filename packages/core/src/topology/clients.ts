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
    input.connections.filter((c) => c.type !== 'direct').map((c) => [c.name, c]),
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

  for (const c of network.values()) {
    const client = clientOf(c.name, { vhost: c.vhost, user: c.user, host: c.peer_host });
    if (client) {
      client.connections += 1;
      addUnique(client.users, c.user);
      addUnique(client.hosts, c.peer_host);
      const product = c.client_properties?.product;
      const version = c.client_properties?.version;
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
    const d = consumer.channel_details;
    const vhost = consumer.queue.vhost;
    const client = clientOf(d.connection_name, { vhost, user: d.user, host: d.peer_host });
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
    const d = channel.connection_details;
    const client = clientOf(d?.name, {
      vhost: channel.vhost,
      user: channel.user,
      host: d?.peer_host,
    });
    if (!client) {
      continue;
    }
    for (const p of channel.publishes ?? []) {
      const key = JSON.stringify([client.vhost, client.name, p.exchange.name]);
      const edge = publishes.get(key) ?? {
        vhost: client.vhost,
        client: client.name,
        exchange: p.exchange.name,
        rate: 0,
      };
      edge.rate += p.stats?.publish_details?.rate ?? 0;
      publishes.set(key, edge);
    }
  }

  return {
    clients: [...clients.values()].sort((a, b) => a.name.localeCompare(b.name)),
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
export function withClients(t: Topology, layer: ClientLayer): Topology {
  const ids = new Set(t.nodes.map((n) => n.id));
  const inScope = (vhost: string) => t.vhost === null || t.vhost === vhost;
  const nodes: TopologyNode[] = layer.clients
    .filter((c) => inScope(c.vhost))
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
  for (const c of layer.consumes) {
    const source = queueId(c.vhost, c.queue);
    const target = clientId(c.vhost, c.client);
    if (inScope(c.vhost) && ids.has(source)) {
      edges.push({
        id: `consume:${source}->${target}`,
        kind: 'consume',
        source,
        target,
        consumers: c.consumers,
        prefetch: c.prefetch,
      });
    }
  }
  for (const p of layer.publishes) {
    const source = clientId(p.vhost, p.client);
    const target = exchangeId(p.vhost, p.exchange);
    if (inScope(p.vhost) && ids.has(target)) {
      edges.push({
        id: `publish:${source}->${target}`,
        kind: 'publish',
        source,
        target,
        publishRate: p.rate,
      });
    }
  }
  return { ...t, nodes: [...t.nodes, ...nodes], edges: [...t.edges, ...edges] };
}
