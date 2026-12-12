import { Field } from '@platform/ui/Field';
import type { StreamFilter } from '@rabbit-ui/core/messages/stream.dto';
import type { FilterInput } from './filter-fields.dto';
import type { JSX } from 'react';

export const EMPTY_FILTER: FilterInput = { text: '', headerKey: '', headerValue: '' };

export function toStreamFilter(input: FilterInput): StreamFilter | undefined {
  const filter: StreamFilter = {};
  if (input.text) {
    filter.text = input.text;
  }
  if (input.headerKey) {
    filter.header = input.headerValue
      ? { key: input.headerKey, value: input.headerValue }
      : { key: input.headerKey };
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
}

/** Optional filter, applied on the server while reading. */
export function FilterFields({
  value,
  onChange,
}: {
  value: FilterInput;
  onChange: (value: FilterInput) => void;
}): JSX.Element {
  return (
    <>
      <Field
        label="Payload contains"
        optional
        hint="Case-insensitive; binary payloads never match."
      >
        <input
          className="input input--mono"
          value={value.text}
          onChange={(event) => onChange({ ...value, text: event.target.value })}
        />
      </Field>
      <div className="filter-header">
        <Field label="Header" optional>
          <input
            className="input input--mono"
            placeholder="name"
            value={value.headerKey}
            onChange={(event) => onChange({ ...value, headerKey: event.target.value })}
          />
        </Field>
        <Field label="Equals">
          <input
            className="input input--mono"
            placeholder="any value"
            disabled={!value.headerKey}
            value={value.headerValue}
            onChange={(event) => onChange({ ...value, headerValue: event.target.value })}
          />
        </Field>
      </div>
    </>
  );
}
