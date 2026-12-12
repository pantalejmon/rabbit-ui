import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { effectiveVhost } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import type { ShovelEndpointForm } from '@rabbit-ui/core/shovels/form.dto';
import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import { brokerApi } from '@platform/api/broker.api';
import { Field } from '@platform/ui/Field';
import { EndpointBroker, pickerConnection } from './EndpointBroker';
import { safeParse } from '../endpoint-uri.logic';
import { FieldIssues } from './FieldIssues';
import type { JSX } from 'react';

const OBJECTS_STALE_MS = 15_000;

const TARGET_LABEL: Record<ShovelEndpointForm['target'], string> = {
  queue: 'Queue',
  exchange: 'Exchange',
  address: 'AMQP 1.0 address',
  original: 'Original exchange and key',
};

/** One side of a shovel: broker, then the queue or exchange it reads from or writes to. */
export function EndpointEditor<TEndpoint extends ShovelEndpointForm>({
  side,
  value,
  onChange,
  connId,
  connections,
  issues,
}: {
  side: 'src' | 'dest';
  value: TEndpoint;
  onChange: (endpoint: TEndpoint) => void;
  connId: string;
  connections: readonly ConnectionSummary[];
  issues: readonly FormIssue[];
}): JSX.Element {
  const set = (patch: Partial<ShovelEndpointForm>) => onChange({ ...value, ...patch });
  const uri = value.uris[0] ?? '';
  const parts = safeParse(uri);
  const vhost = parts ? effectiveVhost(parts) : '/';
  const pickerConn = pickerConnection(uri, connId, connections);
  const objects = useEndpointObjects(pickerConn, vhost, value.target);
  const listId = useId();
  const targets =
    side === 'src'
      ? (['queue', 'exchange'] as const)
      : (['queue', 'exchange', 'original'] as const);

  return (
    <section className="form-section">
      <h3 className="form-section__title">{side === 'src' ? 'Source' : 'Destination'}</h3>
      <div className="form-grid">
        <EndpointBroker
          field={`${side}.uris`}
          uris={value.uris}
          onUrisChange={(uris) => set({ uris })}
          connId={connId}
          connections={connections}
          issues={issues}
        />

        <Field label={side === 'src' ? 'Consume from' : 'Publish to'} className="span-2">
          <div
            className="segmented"
            role="group"
            aria-label={side === 'src' ? 'Consume from' : 'Publish to'}
          >
            {targets.map((target) => (
              <button
                type="button"
                key={target}
                aria-pressed={value.target === target}
                onClick={() => set({ target })}
              >
                {TARGET_LABEL[target]}
              </button>
            ))}
          </div>
          <FieldIssues issues={issues} field={`${side}.target`} />
        </Field>

        {value.target !== 'original' && (
          <Field
            label={TARGET_LABEL[value.target]}
            hint={objects.data ? `${objects.data.length} found on the broker` : undefined}
          >
            <input
              className="input input--mono"
              value={value.name}
              onChange={(event) => set({ name: event.target.value })}
              list={listId}
              spellCheck={false}
              placeholder={pickerConn ? 'Type or pick a name' : 'Name on the remote broker'}
            />
            <datalist id={listId}>
              {(objects.data ?? []).map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <FieldIssues issues={issues} field={`${side}.name`} />
          </Field>
        )}

        {value.target === 'exchange' && (
          <Field
            label={side === 'src' ? 'Binding key' : 'Routing key'}
            hint={side === 'dest' ? 'Empty keeps the original routing key.' : undefined}
          >
            <input
              className="input input--mono"
              value={value.routingKey}
              onChange={(event) => set({ routingKey: event.target.value })}
              placeholder={side === 'src' ? '#' : undefined}
              spellCheck={false}
            />
            <FieldIssues issues={issues} field={`${side}.routingKey`} />
          </Field>
        )}

        {value.target !== 'original' && (
          <label className="check span-2">
            <input
              type="checkbox"
              checked={value.predeclared}
              onChange={(event) => set({ predeclared: event.target.checked })}
            />
            Predeclared: use the existing {value.target} and never declare it
          </label>
        )}
      </div>
    </section>
  );
}

/** Queue or exchange names for the picker; built-in exchanges are left out. */
function useEndpointObjects(
  connId: string | undefined,
  vhost: string,
  target: ShovelEndpointForm['target'],
) {
  return useQuery({
    queryKey: ['shovel-objects', connId, vhost, target],
    queryFn: async () => {
      if (target === 'exchange') {
        const exchanges = await brokerApi.exchanges(connId ?? '', vhost);
        return exchanges
          .map((exchange) => exchange.name)
          .filter((name) => name && !name.startsWith('amq.'));
      }
      return (await brokerApi.queues(connId ?? '', vhost)).map((queue) => queue.name);
    },
    enabled: !!connId && target !== 'original',
    staleTime: OBJECTS_STALE_MS,
    retry: false,
  });
}
