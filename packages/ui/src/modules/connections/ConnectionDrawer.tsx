import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plug } from 'lucide-react';
import type { ConnectionSummary, TestConnectionResult } from '@rabbit-ui/core/connections/contract';
import { problemOf } from '@platform/api/http';
import { connectionsApi } from '@platform/connections/connections.api';
import { ENVIRONMENT_LABEL, ENVIRONMENTS, envColor } from '@platform/connections/environment';
import { Badge } from '@platform/ui/Badge';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import {
  AUTH_LABEL,
  connectionForm,
  connectionInput,
  type AuthType,
  type ConnectionForm,
} from './connection-form';
import { ConnectionTestResult } from './ConnectionTestResult';

const AUTH_TYPES: readonly AuthType[] = ['basic', 'bearer', 'none'];

export function ConnectionDrawer({
  existing,
  onClose,
}: {
  existing: ConnectionSummary | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ConnectionForm>(() => connectionForm(existing));
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const update = (patch: Partial<ConnectionForm>) => setForm((f) => ({ ...f, ...patch }));
  const input = () => connectionInput(form, existing?.id);

  const test = useMutation({
    mutationFn: () => connectionsApi.test(input()),
    onSuccess: setTestResult,
  });
  const save = useMutation({
    mutationFn: () =>
      existing ? connectionsApi.update(existing.id, input()) : connectionsApi.create(input()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['connections'] });
      onClose();
    },
  });

  return (
    <Drawer
      title={existing ? `Edit ${existing.name}` : 'New connection'}
      onClose={onClose}
      footer={
        <>
          <button
            className="btn"
            onClick={() => test.mutate()}
            disabled={test.isPending || !form.managementUrl}
          >
            <Plug /> {test.isPending ? 'Testing…' : 'Test connection'}
          </button>
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            onClick={() => save.mutate()}
            disabled={save.isPending || !form.name || !form.managementUrl}
          >
            {existing ? 'Save changes' : 'Add connection'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <IdentitySection form={form} update={update} />
        <EndpointSection form={form} update={update} />
        <AuthSection form={form} update={update} editing={!!existing} />
        <SafetySection form={form} update={update} />
        <button type="submit" hidden />
      </form>

      {save.isError && (
        <ProblemNotice title="Could not save the connection" problem={problemOf(save.error)} />
      )}
      {test.isError && <ProblemNotice title="Test failed" problem={problemOf(test.error)} />}
      {testResult && <ConnectionTestResult result={testResult} />}
    </Drawer>
  );
}

interface SectionProps {
  form: ConnectionForm;
  update: (patch: Partial<ConnectionForm>) => void;
}

function IdentitySection({ form, update }: SectionProps) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">Identity</h3>
      <Field label="Name">
        <input
          className="input"
          value={form.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="Production EU"
          autoFocus
        />
      </Field>
      <Field
        label="Environment"
        hint="Production and staging get a coloured band so they are never mistaken for development."
      >
        <div className="segmented" role="group" aria-label="Environment">
          {ENVIRONMENTS.map((env) => (
            <button
              type="button"
              key={env}
              aria-pressed={form.environment === env}
              onClick={() => update({ environment: env })}
            >
              <span className="env-dot" style={{ background: envColor(env) }} aria-hidden />{' '}
              {ENVIRONMENT_LABEL[env]}
            </button>
          ))}
        </div>
      </Field>
    </section>
  );
}

function EndpointSection({ form, update }: SectionProps) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">Endpoint</h3>
      <Field label="Management URL" hint="Address of the management plugin, usually port 15672.">
        <input
          className="input input--mono"
          value={form.managementUrl}
          onChange={(e) => update({ managementUrl: e.target.value })}
          placeholder="https://rabbitmq.example.com"
        />
      </Field>
      <Field label="AMQP URL" optional hint="Enables live events and shovel connectivity checks.">
        <input
          className="input input--mono"
          value={form.amqpUrl}
          onChange={(e) => update({ amqpUrl: e.target.value })}
          placeholder="amqps://rabbitmq.example.com:5671"
        />
      </Field>
      <Field
        label="Prometheus URLs"
        optional
        hint="One rabbitmq_prometheus listener per node, usually port 15692. The graph then takes counts and rates from there."
      >
        <textarea
          className="textarea input--mono"
          rows={2}
          value={form.prometheusUrls}
          onChange={(e) => update({ prometheusUrls: e.target.value })}
          placeholder="http://rabbitmq-0.example.com:15692"
        />
      </Field>
    </section>
  );
}

function AuthSection({ form, update, editing }: SectionProps & { editing: boolean }) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">Authentication</h3>
      <div className="segmented" role="group" aria-label="Authentication type">
        {AUTH_TYPES.map((type) => (
          <button
            type="button"
            key={type}
            aria-pressed={form.authType === type}
            onClick={() => update({ authType: type })}
          >
            {AUTH_LABEL[type]}
          </button>
        ))}
      </div>
      {form.authType !== 'none' && (
        <div className="form-grid">
          {form.authType === 'basic' && (
            <Field label="Username">
              <input
                className="input input--mono"
                value={form.username}
                onChange={(e) => update({ username: e.target.value })}
                autoComplete="off"
              />
            </Field>
          )}
          <Field
            label={form.authType === 'basic' ? 'Password' : 'Access token'}
            hint={editing ? 'Leave empty to keep the stored secret.' : undefined}
            className={form.authType === 'bearer' ? 'span-2' : undefined}
          >
            <input
              className="input input--mono"
              type="password"
              value={form.secret}
              onChange={(e) => update({ secret: e.target.value })}
              autoComplete="new-password"
              placeholder={editing ? '••••••••' : ''}
            />
          </Field>
        </div>
      )}
    </section>
  );
}

function SafetySection({ form, update }: SectionProps) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">TLS and safety</h3>
      <Field label="CA certificate file" optional hint="PEM file on the rabbit-ui server.">
        <input
          className="input input--mono"
          value={form.caFile}
          onChange={(e) => update({ caFile: e.target.value })}
          placeholder="/etc/ssl/rabbitmq-ca.pem"
        />
      </Field>
      <label className="check">
        <input
          type="checkbox"
          checked={form.insecureSkipVerify}
          onChange={(e) => update({ insecureSkipVerify: e.target.checked })}
        />
        Skip certificate verification <Badge tone="warn">Development only</Badge>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.readOnly}
          onChange={(e) => update({ readOnly: e.target.checked })}
        />
        Read-only: block every change made through this connection
      </label>
    </section>
  );
}
