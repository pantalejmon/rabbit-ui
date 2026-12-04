import { shovelFormFromValue, type ShovelEndpointForm } from '../shovels/form.js';
import type { ShovelRow } from '../shovels/list.js';
import type { ShovelStatus } from '../management/resources.js';
import { exchangeId, queueId, type TopologyEdge, type TopologyNode } from './model.js';
import { remoteNode, uriPlace } from './remote-nodes.js';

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
    const resolve = (e: Endpoint): string => {
      const place = uriPlace(e.uri);
      if (
        place.host === '' &&
        place.vhost === vhost &&
        (e.object === 'queue' || e.object === 'exchange')
      ) {
        const id = e.object === 'queue' ? queueId(vhost, e.name) : exchangeId(vhost, e.name);
        // Not declared yet – the shovel will create it.
        return nodes.has(id)
          ? id
          : remoteNode(nodes, 'shovel', place, e.object, e.name, 'not declared yet');
      }
      return remoteNode(nodes, 'shovel', place, e.object, e.name);
    };

    // Only shovels with at least one end in this vhost belong to its graph.
    const touches = (e: Endpoint) => {
      const place = uriPlace(e.uri);
      return place.host === '' && place.vhost === vhost;
    };
    if (!touches(ep.src) && !touches(ep.dest)) {
      continue;
    }

    edges.push({
      id: `s:${encodeURIComponent(row.vhost)}/${encodeURIComponent(row.name)}`,
      kind: 'shovel',
      source: resolve(ep.src),
      target: resolve(ep.dest),
      shovel: { name: row.name, vhost: row.vhost, state: row.state, type: row.type },
    });
  }
}
