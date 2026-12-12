import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ViewedMessage } from '@rabbit-ui/core/messages/peek.dto';
import { fmtBytes } from '@platform/format/format.util';
import { Badge } from '@platform/ui/Badge';
import { MessageDetail } from './MessageDetail';
import type { JSX } from 'react';

/**
 * Messages in a list; one expands at a time. Peek, stream reader and tail differ only in
 * what the leading column shows (position, offset, time) and how a message is keyed.
 */
export function MessageList<TMessage extends ViewedMessage>({
  messages,
  emptyText,
  notice,
  label = (_, index) => String(index + 1),
  keyOf = (_, index) => index,
  openFirst = true,
  moveBackHref,
}: {
  messages: readonly TMessage[];
  emptyText: string;
  /** Shown above the list, e.g. that consumed messages exist nowhere else. */
  notice?: ReactNode;
  label?: (message: TMessage, index: number) => string;
  /** Stable key – needed when messages are added at the top. */
  keyOf?: (message: TMessage, index: number) => string | number;
  openFirst?: boolean;
  /** For messages of a queue: a link that moves its messages back to where one died. */
  moveBackHref?: ((toQueue: string) => string) | undefined;
}): JSX.Element {
  const [open, setOpen] = useState<string | number | null>(
    openFirst && messages.length > 0 ? keyOf(messages[0]!, 0) : null,
  );
  if (messages.length === 0) {
    return <p className="panel__empty">{emptyText}</p>;
  }
  return (
    <>
      {notice}
      <ol className="message-list">
        {messages.map((message, index) => {
          const key = keyOf(message, index);
          const expanded = open === key;
          const deaths = Array.isArray(message.properties.headers?.['x-death']);
          return (
            <li key={key} className="message-list__item">
              <button
                className="message-list__summary"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : key)}
              >
                {expanded ? <ChevronDown /> : <ChevronRight />}
                <span className="message-list__index">{label(message, index)}</span>
                <span className="mono message-list__key">
                  {message.routing_key || '(empty key)'}
                </span>
                <span className="message-list__via">
                  via <span className="mono">{message.exchange || '(default exchange)'}</span>
                </span>
                <span className="message-list__badges">
                  {message.redelivered && <Badge tone="warn">Redelivered</Badge>}
                  {deaths && <Badge tone="err">Dead-lettered</Badge>}
                  <span className="message-list__size">{fmtBytes(message.payload_bytes)}</span>
                </span>
              </button>
              {expanded && <MessageDetail message={message} moveBackHref={moveBackHref} />}
            </li>
          );
        })}
      </ol>
    </>
  );
}
