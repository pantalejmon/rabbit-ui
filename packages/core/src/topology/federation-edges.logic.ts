import type { FederationLink } from '../management/resources.dto.js';
import { exchangeId, queueId } from './model.logic.js';
import { remoteNode, uriPlace } from './remote-nodes.logic.js';
import type { TopologyEdge, TopologyNode } from './model.dto.js';

/**
 * Adds the federation links of `vhost` to the graph: an edge from the upstream's exchange or
 * queue – a `remote` node, placed by the link's URI – to the local one it federates into
 * (docs/topology.md#federation-edges). Links come from `/api/federation-links`, so only
 * federation a policy has started is drawn.
 */
export function addFederationLinks(
  vhost: string,
  links: readonly FederationLink[],
  nodes: Map<string, TopologyNode>,
  edges: TopologyEdge[],
): void {
  for (const link of links) {
    if (link.vhost !== vhost) {
      continue;
    }
    const isQueue = link.type === 'queue';
    const local = isQueue ? link.queue : link.exchange;
    if (local === undefined) {
      continue;
    }
    const target = isQueue ? queueId(vhost, local) : exchangeId(vhost, local);
    if (!nodes.has(target)) {
      continue;
    }
    const upstreamName = (isQueue ? link.upstream_queue : link.upstream_exchange) ?? local;
    const place = uriPlace(link.uri);
    const localSource = isQueue ? queueId(vhost, upstreamName) : exchangeId(vhost, upstreamName);
    // An upstream pointing back into this vhost federates between two of its own objects.
    const source =
      place.host === '' && place.vhost === vhost && nodes.has(localSource)
        ? localSource
        : remoteNode(nodes, 'federation', place, isQueue ? 'queue' : 'exchange', upstreamName);
    edges.push({
      id: `f:${encodeURIComponent(vhost)}/${encodeURIComponent(link.node)}/${encodeURIComponent(link.id)}`,
      kind: 'federation',
      source,
      target,
      federation: {
        upstream: link.upstream,
        status: link.status,
        ...(link.error !== undefined && { error: link.error }),
      },
    });
  }
}
