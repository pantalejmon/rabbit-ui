import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import {
  MAX_STREAM_READ_COUNT,
  MAX_STREAM_SCAN,
} from '@rabbit-ui/core/messages/contract.constants';
import type { StreamReadStop } from '@rabbit-ui/core/messages/contract.dto';
import type { StreamMessage, StreamOffset } from '@rabbit-ui/core/messages/stream.dto';
import { brokerApi } from '@platform/api/broker.api';
import { problemText } from '@platform/api/http.util';
import { fmtInt } from '@platform/format/format.util';
import { Field } from '@platform/ui/Field';
import { Panel } from '@platform/ui/Panel';
import { messagesApi } from '../messages.api';
import { useAmqpAccess } from '../useAmqpAccess';
import { MessageList } from '../viewer/MessageList';
import { QueuePicker } from '../viewer/QueuePicker';
import { EMPTY_FILTER, FilterFields, toStreamFilter } from './FilterFields';
import { OffsetPicker, toStreamOffset } from './OffsetPicker';
import type { FilterInput } from './filter-fields.dto';
import type { OffsetInput } from './offset-picker.dto';
import type { JSX } from 'react';

const DEFAULT_COUNT = 20;

const STOP_TEXT: Record<StreamReadStop, string | undefined> = {
  count: undefined,
  end: 'End of the stream.',
  'scan-limit': `Looked at ${fmtInt(MAX_STREAM_SCAN)} messages without filling the page. Load more to keep looking.`,
  'time-limit': 'The broker delivered slowly; the read stopped early. Load more to continue.',
};

interface Pages {
  messages: StreamMessage[];
  nextOffset: number | undefined;
  stoppedBy: StreamReadStop;
}

/** Reads a stream from an offset. Nothing in the stream changes, so this is not a write. */
export function StreamPanel({
  connId,
  vhost,
  initialQueue,
}: {
  connId: string;
  vhost: string;
  initialQueue: string | undefined;
}): JSX.Element {
  const amqp = useAmqpAccess(connId);
  const [queueName, setQueueName] = useState(initialQueue ?? '');
  const [offset, setOffset] = useState<OffsetInput>({ kind: 'first', offset: '', time: '' });
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [filter, setFilter] = useState<FilterInput>(EMPTY_FILTER);
  const [pages, setPages] = useState<Pages | undefined>();

  const queues = useQuery({
    queryKey: ['queues', connId, vhost],
    queryFn: () => brokerApi.queues(connId, vhost),
  });
  const queue = queues.data?.find((queue) => queue.name === queueName);
  const notStream = queue && queue.type !== 'stream';
  const start = toStreamOffset(offset);
  const countValid = Number.isInteger(count) && count >= 1 && count <= MAX_STREAM_READ_COUNT;

  const read = useMutation({
    mutationFn: ({ from }: { from: StreamOffset; more: boolean }) =>
      messagesApi.readStream(connId, {
        vhost,
        queue: queueName,
        offset: from,
        count,
        filter: toStreamFilter(filter),
      }),
    onSuccess: (result, { more }) =>
      setPages((previous) => ({
        messages: more && previous ? [...previous.messages, ...result.messages] : result.messages,
        nextOffset: result.nextOffset ?? previous?.nextOffset,
        stoppedBy: result.stoppedBy,
      })),
  });
  const canRead =
    amqp.available && !!queue && !notStream && !!start && countValid && !read.isPending;
  const stopText = pages && STOP_TEXT[pages.stoppedBy];

  return (
    <div className="messages-layout">
      <div className="messages-layout__main">
        <Panel title="Messages" meta={pages ? `${pages.messages.length} read` : undefined} flush>
          {read.isError && (
            <div className="panel__empty">
              <span className="field__error">{problemText(read.error)}</span>
            </div>
          )}
          {pages ? (
            <>
              <MessageList
                messages={pages.messages}
                emptyText="No messages matched."
                label={(message) => `#${message.offset}`}
                keyOf={(message) => message.offset}
              />
              <div className="stream-more">
                {stopText && <span className="field__hint">{stopText}</span>}
                {pages.nextOffset !== undefined && (
                  <button
                    className="btn btn--sm"
                    disabled={read.isPending}
                    onClick={() =>
                      read.mutate({
                        from: { kind: 'offset', value: pages.nextOffset! },
                        more: true,
                      })
                    }
                  >
                    {read.isPending ? 'Reading…' : `Load more from #${pages.nextOffset}`}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="panel__empty messages-empty">
              <ScrollText /> Pick a stream and a starting point to read it.
            </p>
          )}
        </Panel>
      </div>

      <aside className="messages-layout__side">
        <Panel title="Read">
          <QueuePicker queues={queues.data} value={queueName} onChange={setQueueName} />
          {notStream && (
            <p className="field__error">This is not a stream. Use Peek for other queues.</p>
          )}
          <OffsetPicker value={offset} onChange={setOffset} />
          <Field label="How many" hint={`1 to ${MAX_STREAM_READ_COUNT} per page.`}>
            <input
              className="input input--mono"
              type="number"
              min={1}
              max={MAX_STREAM_READ_COUNT}
              value={count}
              aria-invalid={countValid ? undefined : true}
              onChange={(event) => setCount(event.target.valueAsNumber)}
            />
          </Field>
          <FilterFields value={filter} onChange={setFilter} />
          <button
            className="btn btn--primary publish-button"
            disabled={!canRead}
            title={amqp.reason}
            onClick={() => start && read.mutate({ from: start, more: false })}
          >
            {read.isPending ? 'Reading…' : 'Read stream'}
          </button>
          <p className="field__hint">
            {amqp.reason ??
              'Reading leaves the stream unchanged: a short-lived consumer moves only its own offset.'}
          </p>
        </Panel>
      </aside>
    </div>
  );
}
