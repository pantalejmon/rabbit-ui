import { Link } from 'wouter';
import { ArrowUpRight } from 'lucide-react';
import { displayName, type TopologyEdge, type TopologyNode } from '@rabbit-ui/core/topology/model';
import { sectionHref } from '@platform/shell/navigation';
import { StatusDot } from '@platform/ui/StatusDot';
import { ArgumentsTable } from './ArgumentsTable';
import { PanelSection } from './SidePanel';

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
}: {
  connId: string;
  edge: TopologyEdge;
  source: TopologyNode;
  target: TopologyNode;
  onSelectNode: (id: string) => void;
}) {
  const text = explain(edge, source, target);
  const origin = originText(edge, source);
  const shovel = edge.shovel;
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
                  {displayName(source)}
                </button>
              </td>
            </tr>
            <tr>
              <th scope="row">Destination</th>
              <td>
                <button className="link-button mono" onClick={() => onSelectNode(target.id)}>
                  {displayName(target)}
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
      </PanelSection>
      {edge.arguments && <ArgumentsTable title="Binding arguments" args={edge.arguments} />}
    </>
  );
}
