import type { NodeKind, TopologyNode } from './model.dto.js';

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
