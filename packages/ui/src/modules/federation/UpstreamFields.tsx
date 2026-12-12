import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { UpstreamForm } from '@rabbit-ui/core/federation/upstream.dto';
import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import { EndpointBroker } from '@modules/shovels/editor/EndpointBroker';
import { FieldIssues } from '@modules/shovels/editor/FieldIssues';
import { Field } from '@platform/ui/Field';
import type { JSX } from 'react';

const ACK_MODES: readonly UpstreamForm['ackMode'][] = ['on-confirm', 'on-publish', 'no-ack'];

const ACK_HINT: Record<UpstreamForm['ackMode'], string> = {
  'on-confirm': 'Safest: the upstream message is acknowledged once this broker confirmed it.',
  'on-publish': 'Acknowledged once republished here. Faster; a failure here can lose messages.',
  'no-ack': 'Acknowledged on delivery. Fastest, loses messages whenever the link breaks.',
};

type NumberField = 'prefetchCount' | 'reconnectDelay' | 'maxHops' | 'expires' | 'messageTtl';

const optionalNumber = (text: string): number | undefined =>
  text.trim() ? Number(text) : undefined;

/** The upstream editor's sections: where to federate from and how. */
export function UpstreamFields({
  form,
  onChange,
  issues,
  connId,
  connections,
}: {
  form: UpstreamForm;
  onChange: (form: UpstreamForm) => void;
  issues: readonly FormIssue[];
  connId: string;
  connections: readonly ConnectionSummary[];
}): JSX.Element {
  const set = (patch: Partial<UpstreamForm>) => onChange({ ...form, ...patch });
  const numberInput = (field: NumberField, label: string, placeholder: string, hint?: string) => (
    <Field label={label} optional hint={hint}>
      <input
        className="input input--mono"
        inputMode="numeric"
        value={form[field] ?? ''}
        placeholder={placeholder}
        onChange={(event) => set({ [field]: optionalNumber(event.target.value) })}
      />
      <FieldIssues issues={issues} field={field} />
    </Field>
  );

  return (
    <>
      <section className="form-section">
        <h3 className="form-section__title">Upstream broker</h3>
        <div className="form-grid">
          <EndpointBroker
            field="uris"
            uris={form.uris}
            onUrisChange={(uris) => set({ uris })}
            connId={connId}
            connections={connections}
            issues={issues}
          />
          <Field
            label="Exchange"
            optional
            hint="Federated exchanges receive from this upstream exchange."
          >
            <input
              className="input input--mono"
              value={form.exchange}
              placeholder="Same name as the federated exchange"
              onChange={(event) => set({ exchange: event.target.value })}
            />
          </Field>
          <Field label="Queue" optional hint="Federated queues consume from this upstream queue.">
            <input
              className="input input--mono"
              value={form.queue}
              placeholder="Same name as the federated queue"
              onChange={(event) => set({ queue: event.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Exchange federation</h3>
        <div className="form-grid">
          {numberInput(
            'maxHops',
            'Maximum hops',
            '1',
            'How many federation links a message may cross – stops loops between brokers.',
          )}
          {numberInput(
            'expires',
            'Upstream queue expires (ms)',
            'Never',
            'How long the queue on the upstream survives without this link.',
          )}
          {numberInput(
            'messageTtl',
            'Message TTL (ms)',
            'No limit',
            'How long messages wait in that queue while the link is down.',
          )}
        </div>
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Delivery</h3>
        <Field label="Acknowledgement" hint={ACK_HINT[form.ackMode]}>
          <div className="segmented" role="group" aria-label="Acknowledgement">
            {ACK_MODES.map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={form.ackMode === mode}
                onClick={() => set({ ackMode: mode })}
              >
                {mode}
              </button>
            ))}
          </div>
          <FieldIssues issues={issues} field="ackMode" />
        </Field>
        <div className="form-grid">
          {numberInput('prefetchCount', 'Prefetch', '1000')}
          {numberInput('reconnectDelay', 'Reconnect delay (s)', '5')}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={form.trustUserId}
            onChange={(event) => set({ trustUserId: event.target.checked })}
          />
          Keep the user-id property of federated messages
        </label>
      </section>
    </>
  );
}
