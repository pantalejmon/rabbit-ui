import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import type { MessageProperties } from '@rabbit-ui/core/management/resources.dto';
import type { ViewedMessage } from '@rabbit-ui/core/messages/peek.dto';
import { DeathHistory } from './DeathHistory';
import { PayloadView } from './PayloadView';
import type { JSX } from 'react';

const PROPERTY_LABEL: Record<Exclude<keyof MessageProperties, 'headers'>, string> = {
  content_type: 'Content type',
  content_encoding: 'Content encoding',
  delivery_mode: 'Delivery mode',
  priority: 'Priority',
  correlation_id: 'Correlation id',
  reply_to: 'Reply to',
  expiration: 'Expiration (ms)',
  message_id: 'Message id',
  timestamp: 'Timestamp',
  type: 'Type',
  user_id: 'User id',
  app_id: 'App id',
};

function propertyText(key: keyof typeof PROPERTY_LABEL, value: unknown): string {
  if (key === 'delivery_mode') {
    return value === 2 ? '2 (persistent)' : '1 (transient)';
  }
  if (key === 'timestamp' && typeof value === 'number') {
    return new Date(value * 1000).toISOString();
  }
  return String(value);
}

const headerText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/** Payload, properties, headers and the dead-letter history of one message. */
export function MessageDetail({
  message,
  moveBackHref,
}: {
  message: ViewedMessage;
  moveBackHref?: ((toQueue: string) => string) | undefined;
}): JSX.Element {
  const props = message.properties;
  const keys = (Object.keys(PROPERTY_LABEL) as Array<keyof typeof PROPERTY_LABEL>).filter(
    (key) => props[key] !== undefined,
  );
  const entries = Object.entries(props.headers ?? {}).filter(([name]) => name !== 'x-death');
  // x-first-death-* and x-last-death-* repeat what the history above them explains
  const isDeathHeader = (key: string) => /^x-(first|last)-death-/.test(key);
  const headers = entries.filter(([name]) => !isDeathHeader(name));
  const deathHeaders = entries.filter(([name]) => isDeathHeader(name));

  return (
    <div className="message-detail">
      <DeathHistory headers={props.headers} moveBackHref={moveBackHref} />
      <PayloadView message={message} />
      <div className="message-detail__meta">
        <section>
          <h4>Properties</h4>
          {keys.length === 0 ? (
            <p className="field__hint">None set.</p>
          ) : (
            <dl className="kv">
              {keys.map((key) => (
                <Fragment key={key}>
                  <dt>{PROPERTY_LABEL[key]}</dt>
                  <dd className="mono">{propertyText(key, props[key])}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </section>
        <section>
          <h4>Headers</h4>
          {headers.length === 0 && deathHeaders.length === 0 ? (
            <p className="field__hint">None.</p>
          ) : (
            <HeaderList headers={headers} />
          )}
          {deathHeaders.length > 0 && (
            <details className="message-detail__more">
              <summary>
                <ChevronRight className="summary-chevron" aria-hidden />
                Dead-letter headers ({deathHeaders.length})
              </summary>
              <HeaderList headers={deathHeaders} />
            </details>
          )}
        </section>
      </div>
    </div>
  );
}

function HeaderList({ headers }: { headers: Array<[string, unknown]> }) {
  return (
    <dl className="kv">
      {headers.map(([key, value]) => (
        <Fragment key={key}>
          <dt className="mono">{key}</dt>
          <dd className="mono">{headerText(value)}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
