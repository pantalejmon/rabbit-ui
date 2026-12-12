import type { Exchange, Queue } from '@rabbit-ui/core/management/resources.dto';
import type { MoveDestination } from '@rabbit-ui/core/messages/move.dto';
import { Field } from '@platform/ui/Field';
import { QueuePicker } from '../viewer/QueuePicker';

const KINDS: ReadonlyArray<{ value: MoveDestination['kind']; label: string }> = [
  { value: 'queue', label: 'Queue' },
  { value: 'exchange', label: 'Exchange' },
];

/** Where moved messages go: straight into a queue, or published to an exchange. */
export function DestinationFields({
  value,
  queues,
  exchanges,
  onChange,
}: {
  value: MoveDestination;
  queues: readonly Queue[] | undefined;
  exchanges: readonly Exchange[] | undefined;
  onChange: (value: MoveDestination) => void;
}) {
  return (
    <>
      <div className="field">
        <span className="field__label">Move to</span>
        <div className="segmented segmented--block" role="group" aria-label="Move to">
          {KINDS.map((k) => (
            <button
              key={k.value}
              aria-pressed={value.kind === k.value}
              onClick={() =>
                onChange(
                  k.value === 'queue'
                    ? { kind: 'queue', queue: '' }
                    : { kind: 'exchange', exchange: '', routingKey: '' },
                )
              }
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      {value.kind === 'queue' ? (
        <QueuePicker
          label="Destination queue"
          queues={queues}
          value={value.queue}
          onChange={(queue) => onChange({ kind: 'queue', queue })}
        />
      ) : (
        <>
          <Field label="Destination exchange">
            <select
              className="input input--mono"
              value={value.exchange}
              onChange={(e) => onChange({ ...value, exchange: e.target.value })}
            >
              <option value="">Choose an exchange</option>
              {(exchanges ?? [])
                .filter((x) => x.name !== '' && !x.internal)
                .map((x) => (
                  <option key={x.name} value={x.name}>
                    {x.name} ({x.type})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Routing key" optional hint="Empty keeps each message's own routing key.">
            <input
              className="input input--mono"
              value={value.routingKey}
              onChange={(e) => onChange({ ...value, routingKey: e.target.value })}
            />
          </Field>
        </>
      )}
    </>
  );
}
