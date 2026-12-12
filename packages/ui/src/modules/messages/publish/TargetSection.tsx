import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MessageDraft } from '@rabbit-ui/core/messages/draft.dto';
import { brokerApi } from '@platform/api/broker.api';
import { Field } from '@platform/ui/Field';
import { RoutePreview } from './RoutePreview';
import type { JSX } from 'react';

/** Exchange and routing key, with the routing preview right under them. */
export function TargetSection({
  connId,
  vhost,
  draft,
  preview,
  onChange,
}: {
  connId: string;
  vhost: string;
  draft: MessageDraft;
  /** The first message of the batch with placeholders filled – what the route is computed for. */
  preview: MessageDraft;
  onChange: (draft: MessageDraft) => void;
}): JSX.Element {
  const listId = useId();
  const exchanges = useQuery({
    queryKey: ['exchanges', connId, vhost],
    queryFn: () => brokerApi.exchanges(connId, vhost),
  });
  const names = (exchanges.data ?? [])
    .map((exchange) => exchange.name)
    .filter((name) => name !== '');

  return (
    <section className="form-section">
      <h3 className="form-section__title">Target</h3>
      <div className="form-grid">
        <Field
          label="Exchange"
          hint="Leave empty for the default exchange: the routing key is the queue name."
        >
          <input
            className="input input--mono"
            list={listId}
            value={draft.exchange}
            placeholder="(default exchange)"
            onChange={(event) => onChange({ ...draft, exchange: event.target.value })}
          />
          <datalist id={listId}>
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label="Routing key">
          <input
            className="input input--mono"
            value={draft.routingKey}
            onChange={(event) => onChange({ ...draft, routingKey: event.target.value })}
          />
        </Field>
      </div>
      <RoutePreview connId={connId} vhost={vhost} draft={preview} />
    </section>
  );
}
