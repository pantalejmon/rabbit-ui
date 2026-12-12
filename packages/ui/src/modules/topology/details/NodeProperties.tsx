import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { PanelSection } from './SidePanel';
import type { JSX } from 'react';

const yesNo = (value: boolean | undefined): string => (value ? 'Yes' : 'No');

export function NodeProperties({ node }: { node: TopologyNode }): JSX.Element {
  return (
    <PanelSection title="Properties">
      <table className="kv-table">
        <tbody>
          <tr>
            <th scope="row">Durable</th>
            <td>{yesNo(node.durable)}</td>
          </tr>
          <tr>
            <th scope="row">Auto-delete</th>
            <td>{yesNo(node.autoDelete)}</td>
          </tr>
          {node.kind === 'queue' && (
            <tr>
              <th scope="row">Exclusive</th>
              <td>{yesNo(node.exclusive)}</td>
            </tr>
          )}
          {node.kind === 'exchange' && (
            <tr>
              <th scope="row">Internal</th>
              <td>{yesNo(node.internal)}</td>
            </tr>
          )}
          {node.node && (
            <tr>
              <th scope="row">{node.members ? 'Leader' : 'Node'}</th>
              <td className="mono">{node.node}</td>
            </tr>
          )}
          {node.members && (
            <tr>
              <th scope="row">Members</th>
              <td className="mono">{node.members.join(', ')}</td>
            </tr>
          )}
        </tbody>
      </table>
    </PanelSection>
  );
}

export function RemoteEndpoint({ node }: { node: TopologyNode }): JSX.Element | null {
  const remote = node.remote;
  if (!remote) {
    return null;
  }
  return (
    <PanelSection title="Remote endpoint">
      <table className="kv-table">
        <tbody>
          <tr>
            <th scope="row">Broker</th>
            <td className="mono">{remote.host}</td>
          </tr>
          <tr>
            <th scope="row">Virtual host</th>
            <td className="mono">{remote.vhost}</td>
          </tr>
          <tr>
            <th scope="row">{remote.object}</th>
            <td className="mono">{displayName(node)}</td>
          </tr>
        </tbody>
      </table>
      {remote.note && (
        <p className="text-2 small">Does not exist yet; the shovel declares it when it starts.</p>
      )}
    </PanelSection>
  );
}
