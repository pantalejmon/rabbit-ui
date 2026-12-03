import { effectiveVhost, isLocalUri, parseAmqpUri } from '../shovels/amqp-uri.js';
import { shovelFormFromValue, type ShovelEndpointForm } from '../shovels/form.js';
import type { ShovelRow } from '../shovels/list.js';
import type { ShovelStatus } from '../management/resources.js';
import { exchangeId, queueId, remoteId, type TopologyEdge, type TopologyNode } from './model.js';

interface Endpoint {
  uri: string | undefined;
  object: 'queue' | 'exchange' | 'address' | 'original';
  name: string;
}

/** Endpoints from the definition, or from the (redacted) status when the definition is hidden. */
function endpoints(row: ShovelRow): { src: Endpoint; dest: Endpoint } | undefined {
  if (row.definition) {
    const f = shovelFormFromValue(row.name, row.vhost, row.definition);
    const ep = (e: ShovelEndpointForm): Endpoint => ({
      uri: e.uris[0],
      object: e.target,
      name: e.name,
    });
    return { src: ep(f.src), dest: ep(f.dest) };
  }
  const s: ShovelStatus | undefined = row.status;
  if (!s) {
    return undefined;
  }
  const pick = (side: 'src' | 'dest'): Endpoint => {
    const q = s[`${side}_queue`];
    const x = s[`${side}_exchange`];
    const a = s[`${side}_address`];
    return {
      uri: s[`${side}_uri`],
      object:
        q !== undefined
          ? 'queue'
          : x !== undefined
            ? 'exchange'
            : a !== undefined
              ? 'address'
              : 'original',
      name: q ?? x ?? a ?? '',
    };
  };
  return { src: pick('src'), dest: pick('dest') };
}

/**
 * Adds shovels that touch `vhost` to the graph: an edge from the source to the
 * destination; endpoints outside the vhost become `remote` nodes.
 */
export function addShovels(
  vhost: string,
  rows: readonly ShovelRow[],
  nodes: Map<string, TopologyNode>,
  edges: TopologyEdge[],
): void {
  for (const row of rows) {
    const ep = endpoints(row);
    if (!ep) {
      continue;
    }
    const resolve = (e: Endpoint): { id: string; local: boolean } | undefined => {
      let host = '?';
      let vh = '?';
      try {
        const p = parseAmqpUri(e.uri ?? '');
        host = isLocalUri(p) ? '' : `${p.host}${p.port ? `:${p.port}` : ''}`;
        vh = effectiveVhost(p);
      } catch {
        /* unparseable – shown as unknown remote */
      }
      if (host === '' && vh === vhost && (e.object === 'queue' || e.object === 'exchange')) {
        const id = e.object === 'queue' ? queueId(vhost, e.name) : exchangeId(vhost, e.name);
        if (nodes.has(id)) {
          return { id, local: true };
        }
        // Not declared yet – the shovel will create it.
        return { id: addRemote('this broker', vh, e, 'not declared yet'), local: true };
      }
      return { id: addRemote(host === '' ? 'this broker' : host, vh, e), local: false };
    };
    const addRemote = (host: string, vh: string, e: Endpoint, note?: string) => {
      const id = remoteId(host, vh, e.object, e.name);
      if (!nodes.has(id)) {
        nodes.set(id, {
          id,
          kind: 'remote',
          vhost: vh,
          name: e.name,
          type: e.object,
          durable: true,
          autoDelete: false,
          arguments: {},
          effectivePolicy: {},
          builtin: false,
          remote: { host, vhost: vh, object: e.object, ...(note ? { note } : {}) },
        });
      }
      return id;
    };

    // Only shovels with at least one end in this vhost belong to its graph.
    const touches = (e: Endpoint) => {
      try {
        const p = parseAmqpUri(e.uri ?? '');
        return isLocalUri(p) && effectiveVhost(p) === vhost;
      } catch {
        return false;
      }
    };
    if (!touches(ep.src) && !touches(ep.dest)) {
      continue;
    }

    const s = resolve(ep.src);
    const d = resolve(ep.dest);
    if (!s || !d) {
      continue;
    }
    edges.push({
      id: `s:${encodeURIComponent(row.vhost)}/${encodeURIComponent(row.name)}`,
      kind: 'shovel',
      source: s.id,
      target: d.id,
      shovel: { name: row.name, vhost: row.vhost, state: row.state, type: row.type },
    });
  }
}
