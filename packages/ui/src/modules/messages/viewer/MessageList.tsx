import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ViewedMessage } from '@rabbit-ui/core/messages/peek.dto';
import { fmtBytes } from '@platform/format/format.util';
import { Badge } from '@platform/ui/Badge';
import { MessageDetail } from './MessageDetail';

/**
 * Messages in a list; one expands at a time. Peek, stream reader and tail differ only in
 * what the leading column shows (position, offset, time) and how a message is keyed.
 */
export function MessageList<T extends ViewedMessage>({
  messages,
  emptyText,
  notice,
  label = (_, i) => String(i + 1),
  keyOf = (_, i) => i,
  openFirst = true,
  moveBackHref,
}: {
  messages: readonly T[];
  emptyText: string;
  /** Shown above the list, e.g. that consumed messages exist nowhere else. */
  notice?: ReactNode;
  label?: (message: T, index: number) => string;
  /** Stable key – needed when messages are added at the top. */
  keyOf?: (message: T, index: number) => string | number;
  openFirst?: boolean;
  /** For messages of a queue: a link that moves its messages back to where one died. */
  moveBackHref?: ((toQueue: string) => string) | undefined;
}) {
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
        {messages.map((m, i) => {
          const key = keyOf(m, i);
          const expanded = open === key;
          const deaths = Array.isArray(m.properties.headers?.['x-death']);
          return (
            <li key={key} className="message-list__item">
              <button
                className="message-list__summary"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : key)}
              >
                {expanded ? <ChevronDown /> : <ChevronRight />}
                <span className="message-list__index">{label(m, i)}</span>
                <span className="mono message-list__key">{m.routing_key || '(empty key)'}</span>
                <span className="message-list__via">
                  via <span className="mono">{m.exchange || '(default exchange)'}</span>
                </span>
                <span className="message-list__badges">
                  {m.redelivered && <Badge tone="warn">Redelivered</Badge>}
                  {deaths && <Badge tone="err">Dead-lettered</Badge>}
                  <span className="message-list__size">{fmtBytes(m.payload_bytes)}</span>
                </span>
              </button>
              {expanded && <MessageDetail message={m} moveBackHref={moveBackHref} />}
            </li>
          );
        })}
      </ol>
    </>
  );
}
