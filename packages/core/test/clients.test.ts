import { describe, expect, it } from 'vitest';
import type { ChannelDetail, Connection, Consumer } from '../src/management/resources.dto.js';
import { clientLayer, withClients } from '../src/topology/clients.logic.js';
import { clientId, exchangeId, queueId } from '../src/topology/model.logic.js';
import type { ClientLayerInput } from '../src/topology/clients.dto.js';
import type { Topology, TopologyNode } from '../src/topology/model.dto.js';

const VHOST = 'shop';

function connection(name: string, extra: Partial<Connection> = {}): Connection {
  return {
    name,
    vhost: VHOST,
    user: 'app',
    peer_host: '10.0.0.7',
    type: 'network',
    ...extra,
  } as Connection;
}

function consumer(queue: string, connectionName: string, prefetch: number): Consumer {
  return {
    consumer_tag: `${queue}-${connectionName}-${prefetch}`,
    queue: { name: queue, vhost: VHOST },
    channel_details: { name: `${connectionName} (1)`, connection_name: connectionName },
    ack_required: true,
    exclusive: false,
    prefetch_count: prefetch,
  };
}

function publisher(connectionName: string, exchange: string, rate: number): ChannelDetail {
  return {
    name: `${connectionName} (2)`,
    vhost: VHOST,
    user: 'app',
    number: 2,
    connection_details: { name: connectionName, peer_host: '10.0.0.7' },
    publishes: [
      { exchange: { name: exchange, vhost: VHOST }, stats: { publish_details: { rate } } },
    ],
  };
}

const named = (name: string) => ({ client_properties: { connection_name: name } });

const input = (over: Partial<ClientLayerInput>): ClientLayerInput => ({
  connections: [],
  consumers: [],
  channels: [],
  publishers: 'shown',
  skippedChannels: 0,
  ownConnectionsOnly: false,
  ...over,
});

describe('clientLayer', () => {
  it('is empty without connections', () => {
    expect(clientLayer(input({}))).toMatchObject({ clients: [], consumes: [], publishes: [] });
  });

  it('groups connections by the name the client gives them', () => {
    const layer = clientLayer(
      input({
        connections: [
          connection('c1', { ...named('billing'), user: 'a', peer_host: '10.0.0.1' }),
          connection('c2', { ...named('billing'), user: 'b', peer_host: '10.0.0.2' }),
          connection('c3', named('audit')),
        ],
      }),
    );
    expect(layer.clients.map((client) => [client.name, client.connections])).toEqual([
      ['audit', 1],
      ['billing', 2],
    ]);
    expect(layer.clients[1]).toMatchObject({ named: true, users: ['a', 'b'] });
  });

  it('names an unnamed connection after its user and host', () => {
    const layer = clientLayer(input({ connections: [connection('c1')] }));
    expect(layer.clients[0]).toMatchObject({ name: 'app from 10.0.0.7', named: false });
  });

  it('leaves out direct connections – shovels and federation links', () => {
    const layer = clientLayer(
      input({
        connections: [connection('Shovel orders', { type: 'direct', peer_host: 'undefined' })],
        consumers: [consumer('q', 'Shovel orders', 1000)],
      }),
    );
    expect(layer.clients).toEqual([]);
    expect(layer.consumes).toEqual([]);
  });

  it('adds up consumers and their prefetch per client and queue', () => {
    const layer = clientLayer(
      input({
        connections: [connection('c1', named('w')), connection('c2', named('w'))],
        consumers: [consumer('q', 'c1', 10), consumer('q', 'c2', 5)],
      }),
    );
    expect(layer.consumes).toEqual([
      { vhost: VHOST, client: 'w', queue: 'q', consumers: 2, prefetch: 15 },
    ]);
  });

  it('treats the edge as unlimited when one consumer has no prefetch limit', () => {
    for (const order of [
      [0, 10],
      [10, 0],
    ]) {
      const layer = clientLayer(
        input({
          connections: [connection('c1', named('w'))],
          consumers: order.map((prefetch) => consumer('q', 'c1', prefetch)),
        }),
      );
      expect(layer.consumes[0]?.prefetch).toBe(0);
    }
  });

  it('adds up the publish rates of a client per exchange', () => {
    const layer = clientLayer(
      input({
        connections: [connection('c1', named('w')), connection('c2', named('w'))],
        channels: [publisher('c1', 'orders', 2), publisher('c2', 'orders', 3)],
      }),
    );
    expect(layer.publishes).toEqual([{ vhost: VHOST, client: 'w', exchange: 'orders', rate: 5 }]);
  });
});

function node(kind: 'exchange' | 'queue', name: string): TopologyNode {
  return {
    id: kind === 'exchange' ? exchangeId(VHOST, name) : queueId(VHOST, name),
    kind,
    vhost: VHOST,
    name,
    type: kind === 'exchange' ? 'topic' : 'classic',
    durable: true,
    autoDelete: false,
    arguments: {},
    effectivePolicy: {},
    builtin: false,
  };
}

describe('withClients', () => {
  const topology: Topology = {
    vhost: VHOST,
    nodes: [node('exchange', 'orders'), node('queue', 'q')],
    edges: [],
    warnings: [],
    generatedAt: '2026-12-04T00:00:00Z',
  };

  it('draws publish edges into exchanges and consume edges out of queues', () => {
    const layer = clientLayer(
      input({
        connections: [connection('c1', named('w'))],
        consumers: [consumer('q', 'c1', 1)],
        channels: [publisher('c1', 'orders', 1)],
      }),
    );
    const extended = withClients(topology, layer);
    const client = clientId(VHOST, 'w');
    expect(extended.nodes.find((topologyNode) => topologyNode.id === client)).toMatchObject({
      kind: 'client',
    });
    expect(extended.edges.map((edge) => [edge.kind, edge.source, edge.target])).toEqual([
      ['consume', queueId(VHOST, 'q'), client],
      ['publish', client, exchangeId(VHOST, 'orders')],
    ]);
  });

  it('leaves out edges to objects the topology does not contain', () => {
    const layer = clientLayer(
      input({
        connections: [connection('c1', named('w'))],
        consumers: [consumer('elsewhere', 'c1', 1)],
        channels: [publisher('c1', 'missing', 1)],
      }),
    );
    expect(withClients(topology, layer).edges).toEqual([]);
  });

  it('leaves out clients of another vhost', () => {
    const layer = clientLayer(
      input({ connections: [connection('c1', { ...named('w'), vhost: 'other' })] }),
    );
    expect(withClients(topology, layer).nodes).toHaveLength(2);
  });
});
