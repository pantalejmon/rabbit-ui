import { useQuery } from '@tanstack/react-query';
import { headersFromRows, type MessageDraft } from '@rabbit-ui/core/messages/draft';
import { displayName, exchangeId } from '@rabbit-ui/core/topology/model';
import { simulateRoute, type HeaderValue } from '@rabbit-ui/core/topology/routing';
import { brokerApi } from '@platform/api/broker.api';

/** The topology changes rarely while composing a message; a short-lived snapshot is enough. */
const TOPOLOGY_SNAPSHOT_STALE_MS = 15_000;

/**
 * "This will land in: …" – the routing simulator run on the vhost's current
 * topology. Placeholders are rendered for the first message of the batch.
 */
export function RoutePreview({
  connId,
  vhost,
  draft,
}: {
  connId: string;
  vhost: string;
  draft: MessageDraft;
}) {
  const topology = useQuery({
    queryKey: ['topology-snapshot', connId, vhost],
    queryFn: () => brokerApi.topology(connId, vhost),
    staleTime: TOPOLOGY_SNAPSHOT_STALE_MS,
  });
  if (!topology.data) {
    return (
      <p className="route-preview route-preview--muted">
        {topology.isError ? 'Route preview unavailable.' : 'Loading topology…'}
      </p>
    );
  }
  const id = exchangeId(vhost, draft.exchange);
  if (!topology.data.nodes.some((n) => n.id === id)) {
    return (
      <p className="route-preview route-preview--err">
        Exchange “{draft.exchange}” does not exist in this virtual host.
      </p>
    );
  }
  const route = simulateRoute(topology.data, {
    exchangeId: id,
    routingKey: draft.routingKey,
    // header rows hold text, numbers and booleans only
    headers: headersFromRows(draft.headers) as Record<string, HeaderValue>,
  });
  const names = route.queues.map((qid) => {
    const node = topology.data.nodes.find((n) => n.id === qid);
    return node ? displayName(node) : qid;
  });
  if (route.uncertain.length > 0) {
    return (
      <p className="route-preview route-preview--warn">
        Cannot predict the route: an exchange of a plugin type is on the way.
      </p>
    );
  }
  if (route.unroutable || names.length === 0) {
    return (
      <p className="route-preview route-preview--warn">
        No queue matches – the message would be dropped (routed: false).
      </p>
    );
  }
  return (
    <p className="route-preview">
      Lands in{' '}
      {names.map((name, i) => (
        <span key={name}>
          {i > 0 && ', '}
          <code>{name}</code>
        </span>
      ))}
    </p>
  );
}
