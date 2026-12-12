import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { EditIssue } from '@rabbit-ui/core/topology/object-validation.dto';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';
import { Field } from '@platform/ui/Field';
import { EditIssues } from './EditIssues';
import { QueueArgumentField } from './QueueArgumentField';
import { RawArguments } from './RawArguments';
import { specsFor } from './queue-form.logic';
import type { QueueFormState } from './queue-form.dto';
import type { JSX } from 'react';

const QUEUE_KINDS: readonly QueueKind[] = ['classic', 'quorum', 'stream'];

const KIND_LABEL: Record<QueueKind, string> = {
  classic: 'Classic',
  quorum: 'Quorum',
  stream: 'Stream',
};

const KIND_HINT: Record<QueueKind, string> = {
  quorum: 'Replicated and durable. The default choice for messages that matter.',
  stream: 'Append-only log: consumers read without removing messages and can replay by offset.',
  classic: 'Single-node queue. Fast, not replicated.',
};

/** Name, type, durability and arguments of a queue – for creating and for editing one. */
export function QueueFormFields({
  state,
  onChange,
  exchanges,
  issues,
}: {
  state: QueueFormState;
  onChange: (state: QueueFormState) => void;
  exchanges: TopologyNode[];
  issues: readonly EditIssue[];
}): JSX.Element {
  const set = (change: Partial<QueueFormState>) => onChange({ ...state, ...change });
  return (
    <>
      <section className="form-section">
        <Field label="Name">
          <input
            className="input input--mono"
            value={state.name}
            onChange={(event) => set({ name: event.target.value })}
            autoFocus
            placeholder="orders.created"
          />
          <EditIssues issues={issues} field="name" />
        </Field>
        <Field label="Type" hint={KIND_HINT[state.kind]}>
          <div className="segmented" role="group" aria-label="Type">
            {QUEUE_KINDS.map((queueKind) => (
              <button
                type="button"
                key={queueKind}
                aria-pressed={state.kind === queueKind}
                onClick={() => set({ kind: queueKind })}
              >
                {KIND_LABEL[queueKind]}
              </button>
            ))}
          </div>
        </Field>
        {state.kind === 'classic' && (
          <div className="check-row">
            <label className="check">
              <input
                type="checkbox"
                checked={state.durable}
                onChange={(event) => set({ durable: event.target.checked })}
              />{' '}
              Durable
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={state.autoDelete}
                onChange={(event) => set({ autoDelete: event.target.checked })}
              />{' '}
              Auto-delete
            </label>
          </div>
        )}
        <EditIssues issues={issues} field="durable" />
        <EditIssues issues={issues} field="autoDelete" />
      </section>

      <section className="form-section">
        <h3 className="form-section__title">{KIND_LABEL[state.kind]} queue arguments</h3>
        <div className="form-grid">
          {specsFor(state.kind).map((spec) => (
            <QueueArgumentField
              key={spec.key}
              spec={spec}
              value={state.values[spec.key] ?? ''}
              onChange={(value) => set({ values: { ...state.values, [spec.key]: value } })}
              exchanges={exchanges}
              issues={issues}
            />
          ))}
        </div>
        <h3 className="form-section__title">Other arguments</h3>
        <RawArguments rows={state.raw} onChange={(raw) => set({ raw })} />
      </section>
    </>
  );
}
