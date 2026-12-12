import { ENVIRONMENT_LABEL } from '@platform/connections/environment.logic';
import { Field } from '@platform/ui/Field';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import { effectiveVhost, isLocalUri } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useVhosts } from '@platform/connections/useVhosts';
import {
  brokerModeOf,
  connectionForUri,
  CUSTOM_URI_TEMPLATE,
  localUri,
  safeParse,
  uriForConnection,
  type BrokerMode,
} from '../endpoint-uri';
import { FieldIssues } from './FieldIssues';
import { UriBuilder } from './UriBuilder';

const MODE_LABEL: Record<BrokerMode, string> = {
  local: 'This broker',
  connection: 'Saved connection',
  custom: 'Custom URI',
};

/**
 * Where an endpoint lives: this broker, a saved connection (credentials stay on the server)
 * or a custom URI, plus failover URIs. Reports the connection whose management API can list
 * queues and exchanges for the pickers.
 */
export function EndpointBroker({
  field,
  uris,
  onUrisChange,
  connId,
  connections,
  issues,
}: {
  /** Form path of the URI list, e.g. `src.uris`; validation issues are matched by it. */
  field: string;
  uris: string[];
  onUrisChange: (uris: string[]) => void;
  connId: string;
  connections: readonly ConnectionSummary[];
  issues: readonly FormIssue[];
}) {
  const uri = uris[0] ?? '';
  const [mode, setMode] = useState<BrokerMode>(() => brokerModeOf(uri, connections));
  const parts = safeParse(uri);
  const vhost = parts ? effectiveVhost(parts) : '/';
  const linked = mode === 'connection' ? connectionForUri(uri, connections) : undefined;
  const amqpConnections = connections.filter((c) => c.amqpUrl);
  const vhosts = useVhosts(mode === 'local' ? connId : linked?.id);
  const setUri = (next: string) => onUrisChange([next, ...uris.slice(1)]);

  const switchMode = (next: BrokerMode) => {
    setMode(next);
    const firstConnection = amqpConnections[0];
    if (next === 'local') {
      setUri(localUri(vhost));
    } else if (next === 'connection' && firstConnection) {
      setUri(uriForConnection(firstConnection, '/'));
    } else if (next === 'custom' && (!parts || isLocalUri(parts))) {
      setUri(CUSTOM_URI_TEMPLATE);
    }
  };
  const uriInvalid = issues.some((i) => i.field === `${field}.0` && i.severity === 'error');

  return (
    <>
      <Field label="Broker" className="span-2">
        <div className="segmented" role="group" aria-label="Broker">
          {(['local', 'connection', 'custom'] as const).map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
              disabled={m === 'connection' && amqpConnections.length === 0}
              title={
                m === 'connection' && amqpConnections.length === 0
                  ? 'No saved connection has an AMQP URL'
                  : undefined
              }
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </Field>

      {mode === 'connection' && (
        <Field
          label="Connection"
          hint="Credentials are taken from the saved connection on the server."
        >
          <select
            className="input"
            value={linked?.id ?? ''}
            onChange={(e) => {
              const picked = amqpConnections.find((c) => c.id === e.target.value);
              if (picked) {
                setUri(uriForConnection(picked, vhost));
              }
            }}
          >
            {!linked && <option value="">Choose a connection</option>}
            {amqpConnections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({ENVIRONMENT_LABEL[c.environment]})
              </option>
            ))}
          </select>
        </Field>
      )}

      {(mode === 'local' || (mode === 'connection' && linked)) && (
        <Field label="Virtual host">
          <select
            className="input input--mono"
            value={vhost}
            onChange={(e) =>
              setUri(
                mode === 'connection' && linked
                  ? uriForConnection(linked, e.target.value)
                  : localUri(e.target.value),
              )
            }
          >
            {!(vhosts.data ?? []).some((v) => v.name === vhost) && (
              <option value={vhost}>{vhost}</option>
            )}
            {(vhosts.data ?? []).map((v) => (
              <option key={v.name} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      {mode === 'custom' && <UriBuilder uri={uri} onChange={setUri} />}

      <Field
        label="URI"
        className="span-2"
        hint={uris.length > 1 ? `${uris.length} URIs, tried in order` : undefined}
      >
        <input
          className="input input--mono"
          value={uri}
          onChange={(e) => {
            setUri(e.target.value);
            setMode(brokerModeOf(e.target.value, connections));
          }}
          spellCheck={false}
          aria-invalid={uriInvalid}
        />
        <FieldIssues issues={issues} field={`${field}.0`} />
      </Field>

      {uris.slice(1).map((failover, i) => (
        <div className="field span-2" key={i}>
          <span className="field__label">Failover URI {i + 2}</span>
          <div className="input-pair">
            <input
              className="input input--mono"
              aria-label={`Failover URI ${i + 2}`}
              value={failover}
              onChange={(e) => onUrisChange(uris.map((u, j) => (j === i + 1 ? e.target.value : u)))}
              spellCheck={false}
            />
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              aria-label={`Remove failover URI ${i + 2}`}
              title="Remove"
              onClick={() => onUrisChange(uris.filter((_, j) => j !== i + 1))}
            >
              <Trash2 />
            </button>
          </div>
          <FieldIssues issues={issues} field={`${field}.${i + 1}`} />
        </div>
      ))}
      {mode !== 'local' && (
        <div className="span-2">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => onUrisChange([...uris, ''])}
          >
            <Plus /> Add failover URI
          </button>
        </div>
      )}
    </>
  );
}

/** Connection whose management API lists the endpoint's queues and exchanges, if known. */
export function pickerConnection(
  uri: string,
  connId: string,
  connections: readonly ConnectionSummary[],
): string | undefined {
  const parts = safeParse(uri);
  if (parts && isLocalUri(parts)) {
    return connId;
  }
  return connectionForUri(uri, connections)?.id;
}
