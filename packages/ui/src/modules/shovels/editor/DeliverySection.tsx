import type { ShovelForm } from '@rabbit-ui/core/shovels/form.dto';
import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import { Field } from '@platform/ui/Field';
import { FieldIssues } from './FieldIssues';
import type { JSX } from 'react';

const ACK_MODES: readonly ShovelForm['ackMode'][] = ['on-confirm', 'on-publish', 'no-ack'];

const ACK_HINT: Record<ShovelForm['ackMode'], string> = {
  'on-confirm': 'Safest: the source message is acknowledged after the destination confirmed it.',
  'on-publish':
    'Acknowledged once published. Faster, but messages can be lost if the destination fails.',
  'no-ack': 'Acknowledged on delivery. Fastest, loses messages on any failure.',
};

const DEFAULT_DELETE_AFTER_MESSAGES = 1000;

const optionalNumber = (text: string): number | undefined => (text ? Number(text) : undefined);

export function DeliverySection({
  form,
  onChange,
  issues,
}: {
  form: ShovelForm;
  onChange: (form: ShovelForm) => void;
  issues: readonly FormIssue[];
}): JSX.Element {
  const setSrc = (patch: Partial<ShovelForm['src']>) =>
    onChange({ ...form, src: { ...form.src, ...patch } });
  const setDest = (patch: Partial<ShovelForm['dest']>) =>
    onChange({ ...form, dest: { ...form.dest, ...patch } });
  const deleteAfter = form.src.deleteAfter;

  return (
    <section className="form-section">
      <h3 className="form-section__title">Delivery</h3>
      <Field label="Acknowledgement" hint={ACK_HINT[form.ackMode]}>
        <div className="segmented" role="group" aria-label="Acknowledgement">
          {ACK_MODES.map((mode) => (
            <button
              type="button"
              key={mode}
              aria-pressed={form.ackMode === mode}
              onClick={() => onChange({ ...form, ackMode: mode })}
            >
              {mode}
            </button>
          ))}
        </div>
      </Field>
      <div className="form-grid">
        <Field label="Prefetch" optional>
          <input
            className="input input--mono"
            inputMode="numeric"
            value={form.src.prefetchCount ?? ''}
            placeholder="1000"
            onChange={(event) => setSrc({ prefetchCount: optionalNumber(event.target.value) })}
          />
          <FieldIssues issues={issues} field="src.prefetchCount" />
        </Field>
        <Field label="Reconnect delay (s)" optional>
          <input
            className="input input--mono"
            inputMode="numeric"
            value={form.reconnectDelay ?? ''}
            placeholder="5"
            onChange={(event) =>
              onChange({ ...form, reconnectDelay: optionalNumber(event.target.value) })
            }
          />
        </Field>
        <Field label="Stop after" className="span-2">
          <div className="segmented" role="group" aria-label="Stop after">
            <button
              type="button"
              aria-pressed={deleteAfter === 'never'}
              onClick={() => setSrc({ deleteAfter: 'never' })}
            >
              Never
            </button>
            <button
              type="button"
              aria-pressed={deleteAfter === 'queue-length'}
              onClick={() => setSrc({ deleteAfter: 'queue-length' })}
            >
              Current queue length
            </button>
            <button
              type="button"
              aria-pressed={typeof deleteAfter === 'number'}
              onClick={() => setSrc({ deleteAfter: DEFAULT_DELETE_AFTER_MESSAGES })}
            >
              A number of messages
            </button>
          </div>
          {typeof deleteAfter === 'number' && (
            <input
              className="input input--mono input--narrow"
              aria-label="Messages"
              inputMode="numeric"
              value={deleteAfter}
              onChange={(event) => setSrc({ deleteAfter: Number(event.target.value) })}
            />
          )}
          <FieldIssues issues={issues} field="src.deleteAfter" />
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={form.dest.addForwardHeaders}
            onChange={(event) => setDest({ addForwardHeaders: event.target.checked })}
          />
          Add forwarding headers
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.dest.addTimestampHeader}
            onChange={(event) => setDest({ addTimestampHeader: event.target.checked })}
          />
          Add timestamp header
        </label>
      </div>
    </section>
  );
}
