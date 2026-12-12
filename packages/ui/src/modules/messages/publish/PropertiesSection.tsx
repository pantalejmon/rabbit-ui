import type { DraftIssue, DraftProperties, MessageDraft } from '@rabbit-ui/core/messages/draft.dto';
import { Field } from '@platform/ui/Field';
import type { JSX } from 'react';

type TextProperty = Exclude<keyof DraftProperties, 'persistent' | 'timestamp'>;

const TEXT_FIELDS: ReadonlyArray<{
  key: TextProperty;
  label: string;
  placeholder?: string;
  hint?: string;
  numeric?: boolean;
}> = [
  { key: 'contentType', label: 'Content type', placeholder: 'application/json' },
  { key: 'contentEncoding', label: 'Content encoding', placeholder: 'gzip' },
  { key: 'messageId', label: 'Message id', placeholder: '{{uuid}}' },
  { key: 'correlationId', label: 'Correlation id' },
  { key: 'replyTo', label: 'Reply to', placeholder: 'queue name' },
  { key: 'type', label: 'Type', placeholder: 'order.created' },
  { key: 'appId', label: 'App id' },
  {
    key: 'userId',
    label: 'User id',
    hint: 'The broker rejects the message unless this is the user rabbit-ui connects as.',
  },
  { key: 'expiration', label: 'Expiration (ms)', placeholder: '60000', numeric: true },
  {
    key: 'priority',
    label: 'Priority',
    placeholder: '0–255',
    numeric: true,
    hint: 'Only priority queues use it.',
  },
];

/** AMQP basic properties. Empty fields are not sent. */
export function PropertiesSection({
  draft,
  issues,
  onChange,
}: {
  draft: MessageDraft;
  issues: readonly DraftIssue[];
  onChange: (draft: MessageDraft) => void;
}): JSX.Element {
  const properties = draft.properties;
  const set = (patch: Partial<DraftProperties>) =>
    onChange({ ...draft, properties: { ...properties, ...patch } });

  return (
    <section className="form-section">
      <h3 className="form-section__title">Properties</h3>
      <div className="check-row">
        <label>
          <input
            type="checkbox"
            checked={properties.persistent}
            onChange={(event) => set({ persistent: event.target.checked })}
          />
          Persistent (delivery mode 2)
        </label>
        <label>
          <input
            type="checkbox"
            checked={properties.timestamp}
            onChange={(event) => set({ timestamp: event.target.checked })}
          />
          Timestamp with the publish time
        </label>
      </div>
      <div className="form-grid">
        {TEXT_FIELDS.map((field) => {
          const error = issues.find((issue) => issue.field === `properties.${field.key}`)?.message;
          return (
            <Field key={field.key} label={field.label} optional hint={field.hint} error={error}>
              <input
                className="input input--mono"
                inputMode={field.numeric ? 'numeric' : undefined}
                aria-invalid={error ? true : undefined}
                value={properties[field.key]}
                placeholder={field.placeholder}
                onChange={(event) => set({ [field.key]: event.target.value })}
              />
            </Field>
          );
        })}
      </div>
    </section>
  );
}
