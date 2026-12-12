import { useId } from 'react';
import type { Queue } from '@rabbit-ui/core/management/resources.dto';
import { Field } from '@platform/ui/Field';
import type { JSX } from 'react';

/** Free-text queue name with suggestions, and a one-line summary of the chosen queue. */
export function QueuePicker({
  label = 'Queue',
  queues,
  value,
  onChange,
}: {
  label?: string;
  /** Undefined while loading – then an unknown name is not an error yet. */
  queues: readonly Queue[] | undefined;
  value: string;
  onChange: (name: string) => void;
}): JSX.Element {
  const listId = useId();
  const queue = queues?.find((queue) => queue.name === value);
  return (
    <>
      <Field
        label={label}
        error={value && queues && !queue ? 'No such queue in this virtual host' : undefined}
      >
        <input
          className="input input--mono"
          list={listId}
          value={value}
          placeholder="queue name"
          onChange={(event) => onChange(event.target.value)}
        />
        <datalist id={listId}>
          {(queues ?? []).map((queue) => (
            <option key={queue.name} value={queue.name}>
              {`${queue.type ?? 'classic'}, ${queue.messages ?? 0} messages`}
            </option>
          ))}
        </datalist>
      </Field>
      {queue && (
        <p className="field__hint">
          {queue.type ?? 'classic'} queue, {queue.messages_ready ?? queue.messages ?? 0} ready,{' '}
          {queue.consumers ?? 0} consumers
        </p>
      )}
    </>
  );
}
