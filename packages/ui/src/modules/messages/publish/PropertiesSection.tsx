import type { DraftIssue, DraftProperties, MessageDraft } from '@rabbit-ui/core/messages/draft.dto';
import { Field } from '@platform/ui/Field';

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
}) {
  const p = draft.properties;
  const set = (patch: Partial<DraftProperties>) =>
    onChange({ ...draft, properties: { ...p, ...patch } });

  return (
    <section className="form-section">
      <h3 className="form-section__title">Properties</h3>
      <div className="check-row">
        <label>
          <input
            type="checkbox"
            checked={p.persistent}
            onChange={(e) => set({ persistent: e.target.checked })}
          />
          Persistent (delivery mode 2)
        </label>
        <label>
          <input
            type="checkbox"
            checked={p.timestamp}
            onChange={(e) => set({ timestamp: e.target.checked })}
          />
          Timestamp with the publish time
        </label>
      </div>
      <div className="form-grid">
        {TEXT_FIELDS.map((f) => {
          const error = issues.find((i) => i.field === `properties.${f.key}`)?.message;
          return (
            <Field key={f.key} label={f.label} optional hint={f.hint} error={error}>
              <input
                className="input input--mono"
                inputMode={f.numeric ? 'numeric' : undefined}
                aria-invalid={error ? true : undefined}
                value={p[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => set({ [f.key]: e.target.value })}
              />
            </Field>
          );
        })}
      </div>
    </section>
  );
}
