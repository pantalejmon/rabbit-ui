import { Field } from '@platform/ui/Field';
import { PROMETHEUS_AUTH_LABEL, STATS_SOURCE_LABEL } from './connection-form.logic';
import type { AuthType, ConnectionForm, StatsSourceType } from './connection-form.dto';
import type { JSX } from 'react';

const SOURCES: readonly StatsSourceType[] = ['management', 'nodes', 'server'];
const AUTH_TYPES: readonly AuthType[] = ['none', 'basic', 'bearer'];

const SOURCE_HINT: Record<StatsSourceType, string> = {
  management: "Counts and rates from the management API's statistics.",
  nodes: 'Read every node’s rabbitmq_prometheus listener directly.',
  server:
    'Query a Prometheus server that already scrapes this cluster – rates from the first reading.',
};

/** Where the graph's counts and rates come from (docs/topology.md#prometheus). */
export function StatsSection({
  form,
  update,
  editing,
}: {
  form: ConnectionForm;
  update: (patch: Partial<ConnectionForm>) => void;
  editing: boolean;
}): JSX.Element {
  return (
    <section className="form-section">
      <h3 className="form-section__title">Statistics</h3>
      <Field label="Counts and rates from" hint={SOURCE_HINT[form.statsSource]}>
        <div className="segmented" role="group" aria-label="Counts and rates from">
          {SOURCES.map((source) => (
            <button
              type="button"
              key={source}
              aria-pressed={form.statsSource === source}
              onClick={() => update({ statsSource: source })}
            >
              {STATS_SOURCE_LABEL[source]}
            </button>
          ))}
        </div>
      </Field>
      {form.statsSource === 'nodes' && (
        <Field label="Prometheus URLs" hint="One listener per node, usually port 15692.">
          <textarea
            className="textarea input--mono"
            rows={2}
            value={form.prometheusUrls}
            onChange={(event) => update({ prometheusUrls: event.target.value })}
            placeholder="http://rabbitmq-0.example.com:15692"
          />
        </Field>
      )}
      {form.statsSource === 'server' && (
        <ServerFields form={form} update={update} editing={editing} />
      )}
    </section>
  );
}

function ServerFields({
  form,
  update,
  editing,
}: {
  form: ConnectionForm;
  update: (patch: Partial<ConnectionForm>) => void;
  editing: boolean;
}) {
  const auth = form.prometheusAuthType;
  return (
    <>
      <Field label="Prometheus server URL">
        <input
          className="input input--mono"
          value={form.prometheusServerUrl}
          onChange={(event) => update({ prometheusServerUrl: event.target.value })}
          placeholder="https://prometheus.example.com"
        />
      </Field>
      <Field
        label="Label selector"
        optional
        hint='Picks this cluster’s series, without braces, e.g. rabbitmq_cluster="prod-eu". Empty: every RabbitMQ series the server has.'
      >
        <input
          className="input input--mono"
          value={form.prometheusSelector}
          onChange={(event) => update({ prometheusSelector: event.target.value })}
          placeholder='job="rabbitmq", rabbitmq_cluster="prod-eu"'
        />
      </Field>
      <Field label="Prometheus authentication">
        <div className="segmented" role="group" aria-label="Prometheus authentication">
          {AUTH_TYPES.map((type) => (
            <button
              type="button"
              key={type}
              aria-pressed={auth === type}
              onClick={() => update({ prometheusAuthType: type })}
            >
              {PROMETHEUS_AUTH_LABEL[type]}
            </button>
          ))}
        </div>
      </Field>
      {auth !== 'none' && (
        <div className="form-grid">
          {auth === 'basic' && (
            <Field label="Prometheus username">
              <input
                className="input input--mono"
                value={form.prometheusUsername}
                onChange={(event) => update({ prometheusUsername: event.target.value })}
                autoComplete="off"
              />
            </Field>
          )}
          <Field
            label={auth === 'basic' ? 'Prometheus password' : 'Prometheus token'}
            hint={
              editing
                ? 'Leave empty to keep the stored one, unless the address changes.'
                : undefined
            }
            className={auth === 'bearer' ? 'span-2' : undefined}
          >
            <input
              className="input input--mono"
              type="password"
              value={form.prometheusSecret}
              onChange={(event) => update({ prometheusSecret: event.target.value })}
              autoComplete="new-password"
              placeholder={editing ? '••••••••' : ''}
            />
          </Field>
        </div>
      )}
    </>
  );
}
