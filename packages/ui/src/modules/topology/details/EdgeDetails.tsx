import { Link } from 'wouter';
import { ArrowUpRight, Pencil } from 'lucide-react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { linkStatusTone } from '@modules/federation/link-state.logic';
import { sectionHref } from '@platform/shell/navigation.logic';
import { fmtRate } from '@platform/format/format.util';
import { StatusDot } from '@platform/ui/StatusDot';
import { ArgumentsTable } from './ArgumentsTable';
import { PanelSection } from './SidePanel';
import type { JSX } from 'react';

/** A node's name, with the broker and vhost for an end outside this vhost. */
export function endpointName(node: TopologyNode): string {
  return node.remote
    ? `${displayName(node)} (${node.remote.host}, ${node.remote.vhost})`
    : displayName(node);
}

/** Plain-language meaning of an edge, when it is not obvious. */
function explain(
  edge: TopologyEdge,
  source: TopologyNode,
  target: TopologyNode,
): string | undefined {
  if (edge.kind === 'dead-letter') {
    const key =
      edge.routingKey !== undefined
        ? `with routing key "${edge.routingKey}"`
        : 'with their original routing key';
    return `Messages rejected, expired or dropped by a length limit in ${source.name} are republished to this exchange ${key}.`;
  }
  if (edge.kind === 'alternate') {
    return `Messages that no binding of ${displayName(source)} matches are forwarded here instead of being dropped.`;
  }
  if (edge.implicit) {
    return 'Every queue is bound to the default exchange with its own name as routing key.';
  }
  if (edge.kind === 'shovel') {
    return `Shovel ${edge.shovel?.name ?? ''} consumes from ${displayName(source)} and republishes to ${displayName(target)}.`;
  }
  if (edge.kind === 'federation') {
    const where = source.remote
      ? ` on ${source.remote.host}, virtual host ${source.remote.vhost}`
      : '';
    return target.kind === 'queue'
      ? `Upstream ${edge.federation?.upstream ?? ''} moves messages from queue ${displayName(source)}${where} into ${displayName(target)} while its consumers have capacity.`
      : `Upstream ${edge.federation?.upstream ?? ''} copies messages published to ${displayName(source)}${where} into ${displayName(target)}.`;
  }
  if (edge.kind === 'publish') {
    return `${source.name} publishes to ${displayName(target)}${edge.publishRate ? `, ${fmtRate(edge.publishRate)} over the last sampling period` : ''}.`;
  }
  if (edge.kind === 'consume') {
    const consumers = edge.consumers === 1 ? 'one consumer' : `${edge.consumers ?? 0} consumers`;
    return `${target.name} consumes from ${displayName(source)} with ${consumers}, prefetch ${edge.prefetch ? edge.prefetch : 'unlimited'} in total.`;
  }
  return undefined;
}

function originText(edge: TopologyEdge, source: TopologyNode): string | undefined {
  switch (edge.origin) {
    case 'argument':
      return 'Argument on the object';
    case 'policy':
      return `Policy ${source.policy ?? ''}`;
    case 'operator-policy':
      return `Operator policy ${source.operatorPolicy ?? ''}`;
    default:
      return undefined;
  }
}

export function EdgeDetails({
  connId,
  edge,
  source,
  target,
  onSelectNode,
  onEdit,
}: {
  connId: string;
  edge: TopologyEdge;
  source: TopologyNode;
  target: TopologyNode;
  onSelectNode: (id: string) => void;
  /** Present when the user may change this binding. */
  onEdit?: (() => void) | undefined;
}): JSX.Element {
  const text = explain(edge, source, target);
  const origin = originText(edge, source);
  const shovel = edge.shovel;
  const federation = edge.federation;
  return (
    <>
      {shovel && (
        <PanelSection
          title="Shovel"
          meta={
            <>
              <StatusDot
                tone={
                  shovel.state === 'running' ? 'ok' : shovel.state === 'terminated' ? 'err' : 'warn'
                }
              />{' '}
              {shovel.state}
            </>
          }
        >
          <Link
            className="btn btn--sm"
            href={`${sectionHref(connId, 'shovels')}?shovel=${encodeURIComponent(`${shovel.vhost}/${shovel.name}`)}`}
          >
            Open in Shovels <ArrowUpRight />
          </Link>
        </PanelSection>
      )}
      {federation && (
        <PanelSection
          title="Federation link"
          meta={
            <>
              <StatusDot tone={linkStatusTone(federation.status)} /> {federation.status}
            </>
          }
        >
          {federation.error && <p className="text-err mono">{federation.error}</p>}
          <Link className="btn btn--sm" href={sectionHref(connId, 'federation')}>
            Open in Federation <ArrowUpRight />
          </Link>
        </PanelSection>
      )}
      {text && (
        <section className="topo__section">
          <p className="text-2">{text}</p>
        </section>
      )}
      <PanelSection title="Route">
        <table className="kv-table">
          <tbody>
            <tr>
              <th scope="row">Source</th>
              <td>
                <button className="link-button mono" onClick={() => onSelectNode(source.id)}>
                  {endpointName(source)}
                </button>
              </td>
            </tr>
            <tr>
              <th scope="row">Destination</th>
              <td>
                <button className="link-button mono" onClick={() => onSelectNode(target.id)}>
                  {endpointName(target)}
                </button>
              </td>
            </tr>
            {edge.routingKey !== undefined && (
              <tr>
                <th scope="row">Routing key</th>
                <td className="mono">{edge.routingKey === '' ? '(empty)' : edge.routingKey}</td>
              </tr>
            )}
            {origin && (
              <tr>
                <th scope="row">Configured by</th>
                <td>{origin}</td>
              </tr>
            )}
          </tbody>
        </table>
        {onEdit && (
          <button className="btn btn--sm topo__edge-edit" onClick={onEdit}>
            <Pencil /> Edit binding
          </button>
        )}
      </PanelSection>
      {edge.arguments && <ArgumentsTable title="Binding arguments" args={edge.arguments} />}
    </>
  );
}
