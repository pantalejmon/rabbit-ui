import { shovelFormFromValue } from '../shovels/form.logic.js';
import type { ShovelStatus } from '../management/resources.dto.js';
import { exchangeId, queueId } from './model.logic.js';
import { remoteNode, uriPlace } from './remote-nodes.logic.js';
import type { ShovelEndpointForm } from '../shovels/form.dto.js';
import type { ShovelRow } from '../shovels/list.dto.js';
import type { TopologyEdge, TopologyNode } from './model.dto.js';

interface Endpoint {
  uri: string | undefined;
  object: 'queue' | 'exchange' | 'address' | 'original';
  name: string;
}

/** Endpoints from the definition, or from the (redacted) status when the definition is hidden. */
function endpoints(row: ShovelRow): { src: Endpoint; dest: Endpoint } | undefined {
  if (row.definition) {
    const shovelForm = shovelFormFromValue(row.name, row.vhost, row.definition);
    const ep = (endpointForm: ShovelEndpointForm): Endpoint => ({
      uri: endpointForm.uris[0],
      object: endpointForm.target,
      name: endpointForm.name,
    });
    return { src: ep(shovelForm.src), dest: ep(shovelForm.dest) };
  }
  const status: ShovelStatus | undefined = row.status;
  if (!status) {
    return undefined;
  }
  const pick = (side: 'src' | 'dest'): Endpoint => {
    const queue = status[`${side}_queue`];
    const exchange = status[`${side}_exchange`];
    const address = status[`${side}_address`];
    return {
      uri: status[`${side}_uri`],
      object:
        queue !== undefined
          ? 'queue'
          : exchange !== undefined
            ? 'exchange'
            : address !== undefined
              ? 'address'
              : 'original',
      name: queue ?? exchange ?? address ?? '',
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
    const resolve = (endpoint: Endpoint): string => {
      const place = uriPlace(endpoint.uri);
      if (
        place.host === '' &&
        place.vhost === vhost &&
        (endpoint.object === 'queue' || endpoint.object === 'exchange')
      ) {
        const id =
          endpoint.object === 'queue'
            ? queueId(vhost, endpoint.name)
            : exchangeId(vhost, endpoint.name);
        // Not declared yet – the shovel will create it.
        return nodes.has(id)
          ? id
          : remoteNode(nodes, 'shovel', place, endpoint.object, endpoint.name, 'not declared yet');
      }
      return remoteNode(nodes, 'shovel', place, endpoint.object, endpoint.name);
    };

    // Only shovels with at least one end in this vhost belong to its graph.
    const touches = (endpoint: Endpoint) => {
      const place = uriPlace(endpoint.uri);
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
