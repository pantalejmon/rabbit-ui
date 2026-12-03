import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { PeekedMessage } from '@rabbit-ui/core/messages/peek';
import { fmtBytes } from '@platform/format/format';
import { Badge } from '@platform/ui/Badge';
import { MessageDetail } from './MessageDetail';

/** Fetched messages, oldest first; one expands at a time. */
export function MessageList({
  messages,
  removed,
}: {
  messages: readonly PeekedMessage[];
  /** True when they were consumed – then this list is the only copy. */
  removed: boolean;
}) {
  const [open, setOpen] = useState<number | null>(messages.length > 0 ? 0 : null);
  if (messages.length === 0) {
    return <p className="panel__empty">The queue has no ready messages.</p>;
  }
  return (
    <>
      {removed && (
        <p className="message-list__removed">
          These messages were removed from the queue. This page holds the only copy until you leave
          it.
        </p>
      )}
      <ol className="message-list">
        {messages.map((m, i) => {
          const expanded = open === i;
          const deaths = Array.isArray(m.properties.headers?.['x-death']);
          return (
            <li key={i} className="message-list__item">
              <button
                className="message-list__summary"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : i)}
              >
                {expanded ? <ChevronDown /> : <ChevronRight />}
                <span className="message-list__index">{i + 1}</span>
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
              {expanded && <MessageDetail message={m} />}
            </li>
          );
        })}
      </ol>
    </>
  );
}
