import type { Arguments } from '../types.js';

export type NodeKind = 'exchange' | 'queue';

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
  /** Erlang node (classic) or leader (quorum / stream). */
  node?: string;
  members?: string[];
  stats?: NodeStats;
}

export type EdgeKind = 'binding' | 'dead-letter' | 'alternate';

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
  /** The default exchange's binding to every queue. Hidden by default. */
  implicit?: boolean;
  origin?: SettingOrigin;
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

export function nodeId(kind: NodeKind, vhost: string, name: string): string {
  return kind === 'exchange' ? exchangeId(vhost, name) : queueId(vhost, name);
}

export function parseNodeId(id: string): { kind: NodeKind; vhost: string; name: string } {
  const m = /^([xq]):([^/]*)\/(.*)$/.exec(id);
  if (!m) throw new Error(`Invalid node id ${id}`);
  return {
    kind: m[1] === 'x' ? 'exchange' : 'queue',
    vhost: decodeURIComponent(m[2]!),
    name: decodeURIComponent(m[3]!),
  };
}

/** Display name; the default exchange has an empty name. */
export function displayName(node: Pick<TopologyNode, 'kind' | 'name'>): string {
  return node.kind === 'exchange' && node.name === '' ? '(AMQP default)' : node.name;
}
