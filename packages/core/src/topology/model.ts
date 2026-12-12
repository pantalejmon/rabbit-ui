import type { Arguments } from '../management/resources.js';

/**
 * `remote`: a shovel endpoint or federation upstream outside the vhost shown (another vhost or
 * broker). `client`: an application connected to the broker (the clients layer).
 */
export type NodeKind = 'exchange' | 'queue' | 'remote' | 'client';

/** Volatile numbers – kept apart from structure so updates do not trigger re-layout. */
export interface NodeStats {
  /** Queue: total / ready / unacknowledged messages. */
  messages?: number;
  ready?: number;
  unacked?: number;
  consumers?: number;
  consumerUtilisation?: number;
  /** Queue: incoming publish rate; exchange: messages published into it. */
  publishIn?: number;
  /** Exchange: messages routed out of it. */
  publishOut?: number;
  /** Queue: deliver + get rate. */
  deliver?: number;
  ack?: number;
  redeliver?: number;
  /** Queue process state (`running`, `idle`, `flow`, `down`, …). */
  state?: string;
}

export interface TopologyNode {
  /** Stable id: `x:<vhost>/<name>` or `q:<vhost>/<name>` (URI-encoded parts). */
  id: string;
  kind: NodeKind;
  vhost: string;
  /** Empty string for the default exchange. */
  name: string;
  /** Exchange type (`topic`, `x-consistent-hash`, …) or queue type (`classic`, `quorum`, `stream`). */
  type: string;
  durable: boolean;
  autoDelete: boolean;
  /** Exchanges only. */
  internal?: boolean;
  /** Queues only. */
  exclusive?: boolean;
  arguments: Arguments;
  policy?: string;
  operatorPolicy?: string;
  /** Merged definition of the policy (and operator policy) applying to this object. */
  effectivePolicy: Arguments;
  /** `amq.*` exchanges and the default exchange. */
  builtin: boolean;
  /** Referenced by a dead-letter / alternate-exchange setting but does not exist. */
  missing?: boolean;
  /** Remote endpoints only: where it lives and what it is. */
  remote?: {
    host: string;
    vhost: string;
    object: 'queue' | 'exchange' | 'address' | 'original';
    note?: string;
    /** What reaches it: shovels, federation links or both (drawn in that colour). */
    via: 'shovel' | 'federation' | 'both';
  };
  /** Client nodes only: what is connected under this name. */
  client?: ClientSummary;
  /** Erlang node (classic) or leader (quorum / stream). */
  node?: string;
  members?: string[];
  stats?: NodeStats;
}

export type EdgeKind =
  'binding' | 'dead-letter' | 'alternate' | 'shovel' | 'federation' | 'publish' | 'consume';

/** An application on the clients layer: every connection with the same name in a vhost. */
export interface ClientSummary {
  /** The client set `connection_name`; otherwise it is named after its user and host. */
  named: boolean;
  connections: number;
  users: string[];
  hosts: string[];
  /** Client library and version, e.g. `amqplib 0.10.4`. */
  products: string[];
}

/** Where a dead-letter / alternate-exchange setting came from. */
export type SettingOrigin = 'argument' | 'policy' | 'operator-policy';

export interface TopologyEdge {
  id: string;
  kind: EdgeKind;
  /** Node id. For bindings: the source exchange. */
  source: string;
  target: string;
  /** Binding routing key, or the dead-letter routing key (undefined = original key). */
  routingKey?: string;
  arguments?: Arguments;
  /** Bindings: identifies the binding for deletion (`properties_key`). */
  propertiesKey?: string;
  /** The default exchange's binding to every queue. Hidden by default. */
  implicit?: boolean;
  origin?: SettingOrigin;
  /** Shovel edges: which shovel moves messages along this edge. */
  shovel?: { name: string; vhost: string; state: string; type: 'dynamic' | 'static' };
  /** Federation edges: the upstream and the link's state (`running`, `starting`, `error`, …). */
  federation?: { upstream: string; status: string; error?: string };
  /** Consume edges: consumers and their prefetch; publish edges: messages per second. */
  consumers?: number;
  prefetch?: number;
  publishRate?: number;
}

export interface Topology {
  /** `null` when the topology spans all vhosts. */
  vhost: string | null;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  /** Human-readable findings (missing DLX targets, ambiguous policies, …). */
  warnings: TopologyWarning[];
  generatedAt: string;
}

export interface TopologyWarning {
  code: 'missing-target' | 'ambiguous-policy' | 'dead-letter-cycle';
  message: string;
  nodeIds: string[];
}

const enc = encodeURIComponent;

export function exchangeId(vhost: string, name: string): string {
  return `x:${enc(vhost)}/${enc(name)}`;
}

export function queueId(vhost: string, name: string): string {
  return `q:${enc(vhost)}/${enc(name)}`;
}

export function nodeId(kind: Exclude<NodeKind, 'remote'>, vhost: string, name: string): string {
  return kind === 'exchange' ? exchangeId(vhost, name) : queueId(vhost, name);
}

export function clientId(vhost: string, name: string): string {
  return `c:${enc(vhost)}/${enc(name)}`;
}

export function remoteId(host: string, vhost: string, object: string, name: string): string {
  return `r:${enc(host)}/${enc(vhost)}/${object}/${enc(name)}`;
}

export function parseNodeId(id: string): {
  kind: Exclude<NodeKind, 'remote'>;
  vhost: string;
  name: string;
} {
  const match = /^([xq]):([^/]*)\/(.*)$/.exec(id);
  if (!match) {
    throw new Error(`Invalid node id ${id}`);
  }
  return {
    kind: match[1] === 'x' ? 'exchange' : 'queue',
    vhost: decodeURIComponent(match[2]!),
    name: decodeURIComponent(match[3]!),
  };
}

/** Display name; the default exchange has an empty name. */
export function displayName(node: Pick<TopologyNode, 'kind' | 'name'>): string {
  if (node.name === '' && node.kind !== 'queue') {
    return node.kind === 'remote' ? '(original exchange)' : '(AMQP default)';
  }
  return node.name;
}
