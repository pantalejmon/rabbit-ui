import type { Capabilities } from '@rabbit-ui/core/capabilities/capabilities.dto';
import type { Overview } from '@rabbit-ui/core/management/resources.dto';
import { Badge } from '@platform/ui/Badge';
import { Panel } from '@platform/ui/Panel';
import type { JSX } from 'react';

export function BrokerPanel({
  caps,
  overview,
}: {
  caps: Capabilities;
  overview: Overview | undefined;
}): JSX.Element {
  return (
    <Panel title="Broker">
      <dl className="kv">
        <dt>Node</dt>
        <dd className="mono">{caps.broker.node}</dd>
        <dt>Management</dt>
        <dd>{caps.broker.managementVersion}</dd>
        <dt>Erlang</dt>
        <dd>{caps.broker.erlangVersion ?? '—'}</dd>
        <dt>Rates mode</dt>
        <dd>{overview?.rates_mode ?? '—'}</dd>
        <dt>User</dt>
        <dd>
          {caps.user.name}{' '}
          <span className="text-2">({caps.user.tags.join(', ') || 'no tags'})</span>
        </dd>
        <dt>Exchange types</dt>
        <dd>{caps.exchangeTypes.join(', ')}</dd>
      </dl>
      {caps.plugins && (
        <div className="broker-plugins">
          <h3>Plugins ({caps.plugins.length})</h3>
          <div className="badge-row">
            {caps.plugins.map((plugin) => (
              <Badge key={plugin}>{plugin.replace(/^rabbitmq_/, '')}</Badge>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
