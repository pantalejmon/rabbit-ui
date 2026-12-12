import type { StreamOffset } from '@rabbit-ui/core/messages/stream.dto';
import { Field } from '@platform/ui/Field';

type OffsetKind = StreamOffset['kind'];

export interface OffsetInput {
  kind: OffsetKind;
  /** Offset number as typed. */
  offset: string;
  /** `datetime-local` value, in the viewer's time zone. */
  time: string;
}

const KINDS: ReadonlyArray<{ value: OffsetKind; label: string }> = [
  { value: 'first', label: 'First' },
  { value: 'last', label: 'Last chunk' },
  { value: 'offset', label: 'Offset' },
  { value: 'timestamp', label: 'Time' },
];

const HINT: Record<OffsetKind, string> = {
  first: 'The oldest message the stream still keeps.',
  last: 'The start of the last chunk the broker wrote – a few of the newest messages.',
  offset: 'A position in the stream, as shown next to each message.',
  timestamp: 'Messages from this time on; the broker starts at the chunk containing it.',
};

/** The input as a request offset, or undefined while it is incomplete. */
export function toStreamOffset(input: OffsetInput): StreamOffset | undefined {
  switch (input.kind) {
    case 'first':
    case 'last':
      return { kind: input.kind };
    case 'offset': {
      const value = Number(input.offset);
      return input.offset !== '' && Number.isInteger(value) && value >= 0
        ? { kind: 'offset', value }
        : undefined;
    }
    case 'timestamp': {
      const ms = Date.parse(input.time);
      return Number.isNaN(ms)
        ? undefined
        : { kind: 'timestamp', value: new Date(ms).toISOString() };
    }
  }
}

export function OffsetPicker({
  value,
  onChange,
}: {
  value: OffsetInput;
  onChange: (value: OffsetInput) => void;
}) {
  return (
    <div className="field">
      <span className="field__label">Start at</span>
      <div className="segmented segmented--block" role="group" aria-label="Start at">
        {KINDS.map((kind) => (
          <button
            key={kind.value}
            aria-pressed={value.kind === kind.value}
            onClick={() => onChange({ ...value, kind: kind.value })}
          >
            {kind.label}
          </button>
        ))}
      </div>
      {value.kind === 'offset' && (
        <Field label="Offset">
          <input
            className="input input--mono"
            type="number"
            min={0}
            value={value.offset}
            onChange={(event) => onChange({ ...value, offset: event.target.value })}
          />
        </Field>
      )}
      {value.kind === 'timestamp' && (
        <Field label="Time">
          <input
            className="input input--mono"
            type="datetime-local"
            step={1}
            value={value.time}
            onChange={(event) => onChange({ ...value, time: event.target.value })}
          />
        </Field>
      )}
      <span className="field__hint">{HINT[value.kind]}</span>
    </div>
  );
}
