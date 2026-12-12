import type { ClientSummary } from '@rabbit-ui/core/topology/model.dto';
import { PanelSection } from './SidePanel';
import type { JSX } from 'react';

/** What is connected under a client's name (docs/topology.md#clients). */
export function ClientProperties({ client }: { client: ClientSummary }): JSX.Element {
  const rows: Array<[string, string]> = [
    ['Connections', String(client.connections)],
    ['Users', client.users.join(', ')],
    ['Hosts', client.hosts.join(', ')],
    ['Client library', client.products.join(', ')],
  ];
  return (
    <PanelSection title="Client">
      <table className="kv-table">
        <tbody>
          {rows
            .filter(([, value]) => value !== '')
            .map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className={label === 'Connections' ? undefined : 'mono'}>{value}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {!client.named && (
        <p className="text-2 small">
          The client sets no connection name, so it is named after its user and host. Set
          <span className="mono"> connection_name</span> in the client properties to tell
          applications apart.
        </p>
      )}
    </PanelSection>
  );
}
