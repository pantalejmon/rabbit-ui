import { effectiveVhost, isLocalUri, parseAmqpUri } from '../shovels/amqp-uri.js';
import { remoteId, type TopologyNode } from './model.js';

/** Host and vhost a URI points at; `host` is empty for this broker (`amqp://`, `amqp:///vh`). */
export interface UriPlace {
  host: string;
  vhost: string;
}

/** Where a shovel or federation URI points. `?` for whatever cannot be parsed. */
export function uriPlace(uri: string | undefined): UriPlace {
  try {
    const amqpUriParts = parseAmqpUri(uri ?? '');
    return {
      host: isLocalUri(amqpUriParts)
        ? ''
        : `${amqpUriParts.host}${amqpUriParts.port ? `:${amqpUriParts.port}` : ''}`,
      vhost: effectiveVhost(amqpUriParts),
    };
  } catch {
    // unparseable – drawn as an unknown remote
    return { host: '?', vhost: '?' };
  }
}

/**
 * The id of the `remote` node for an object outside the vhost shown, added to `nodes` the first
 * time. Shovels and federation links to the same object share it.
 */
export function remoteNode(
  nodes: Map<string, TopologyNode>,
  via: 'shovel' | 'federation',
  place: UriPlace,
  object: NonNullable<TopologyNode['remote']>['object'],
  name: string,
  note?: string,
): string {
  const host = place.host === '' ? 'this broker' : place.host;
  const id = remoteId(host, place.vhost, object, name);
  const existing = nodes.get(id);
  if (existing?.remote) {
    if (existing.remote.via !== via) {
      nodes.set(id, { ...existing, remote: { ...existing.remote, via: 'both' } });
    }
  } else {
    nodes.set(id, {
      id,
      kind: 'remote',
      vhost: place.vhost,
      name,
      type: object,
      durable: true,
      autoDelete: false,
      arguments: {},
      effectivePolicy: {},
      builtin: false,
      remote: { host, vhost: place.vhost, object, via, ...(note ? { note } : {}) },
    });
  }
  return id;
}
