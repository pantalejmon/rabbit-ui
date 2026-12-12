import { headersFromRows } from '@rabbit-ui/core/messages/draft.logic';
import type { MessageDraft } from '@rabbit-ui/core/messages/draft.dto';
import { displayName, exchangeId } from '@rabbit-ui/core/topology/model.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { simulateRoute } from '@rabbit-ui/core/topology/routing.logic';
import type { HeaderValue } from '@rabbit-ui/core/topology/routing.dto';
import { useTopologySnapshot } from '../useTopologySnapshot';
import type { JSX } from 'react';
import type { PredictedRoute } from './route-preview.dto';

/** Where `draft` would land on `topology` – shared by the preview and the publish result. */
export function predictRoute(
  topology: Topology,
  vhost: string,
  draft: MessageDraft,
): PredictedRoute {
  const route = simulateRoute(topology, {
    exchangeId: exchangeId(vhost, draft.exchange),
    routingKey: draft.routingKey,
    // header rows hold text, numbers and booleans only
    headers: headersFromRows(draft.headers) as Record<string, HeaderValue>,
  });
  const names = route.queues.map((qid) => {
    const node = topology.nodes.find((node) => node.id === qid);
    return node ? displayName(node) : qid;
  });
  return { route, names };
}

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
}): JSX.Element {
  const topology = useTopologySnapshot(connId, vhost);
  if (!topology.data) {
    return (
      <p className="route-preview route-preview--muted">
        {topology.isError ? 'Route preview unavailable.' : 'Loading topology…'}
      </p>
    );
  }
  if (draft.exchange === '' && draft.routingKey === '') {
    // the untouched form: nothing chosen yet is no reason to warn
    return (
      <p className="route-preview route-preview--muted">
        Pick an exchange, or a queue name as routing key, to see where the message lands.
      </p>
    );
  }
  const id = exchangeId(vhost, draft.exchange);
  if (!topology.data.nodes.some((node) => node.id === id)) {
    return (
      <p className="route-preview route-preview--err">
        Exchange “{draft.exchange}” does not exist in this virtual host.
      </p>
    );
  }
  const { route, names } = predictRoute(topology.data, vhost, draft);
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
      {names.map((name, index) => (
        <span key={name}>
          {index > 0 && ', '}
          <code>{name}</code>
        </span>
      ))}
    </p>
  );
}
