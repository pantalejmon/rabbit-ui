import { brokerApi } from '@platform/api/broker.api';
import { problemText } from '@platform/api/http.util';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { sectionHref } from '@platform/shell/navigation.logic';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Field } from '@platform/ui/Field';
import { Notice } from '@platform/ui/Notice';
import { Panel } from '@platform/ui/Panel';
import { MAX_PEEK_COUNT } from '@rabbit-ui/core/messages/contract.constants';
import type { PeekMode } from '@rabbit-ui/core/messages/peek.dto';
import {
  deliveryLimitOf,
  peekSideEffects,
  peekUnsupported,
} from '@rabbit-ui/core/messages/peek.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, ScrollText } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'wouter';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { messagesApi } from '../messages.api';
import { MessageList } from '../viewer/MessageList';
import { QueuePicker } from '../viewer/QueuePicker';
import { SideEffects } from './SideEffects';
import type { JSX } from 'react';

const DEFAULT_COUNT = 10;
const MODES: ReadonlyArray<{ value: PeekMode; label: string }> = [
  { value: 'requeue', label: 'Peek and put back' },
  { value: 'consume', label: 'Consume and remove' },
];

export function PeekPanel({
  connId,
  vhost,
  initialQueue,
}: {
  connId: string;
  vhost: string;
  initialQueue: string | undefined;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [, setSearch] = useSearchParams();
  const access = useWriteAccess(connId, 'message.peek');
  const caps = useCapabilities(connId);
  const [queueName, setQueueName] = useState(initialQueue ?? '');
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [mode, setMode] = useState<PeekMode>('requeue');
  const [confirming, setConfirming] = useState(false);

  const queues = useQuery({
    queryKey: ['queues', connId, vhost],
    queryFn: () => brokerApi.queues(connId, vhost),
  });
  const queue = queues.data?.find((queue) => queue.name === queueName);
  const type = queue?.type ?? 'classic';
  const unsupported = queue ? peekUnsupported(type) : undefined;
  const effects = queue
    ? peekSideEffects(
        {
          type,
          brokerVersion: caps.data?.broker.version,
          deliveryLimit: deliveryLimitOf(queue),
          consumers: queue.consumers ?? 0,
        },
        mode,
      )
    : [];
  const countValid = Number.isInteger(count) && count >= 1 && count <= MAX_PEEK_COUNT;

  const fetch = useMutation({
    mutationFn: async () => ({
      mode,
      ...(await messagesApi.peek(connId, { vhost, queue: queueName, count, mode })),
    }),
    onSettled: async () => {
      setConfirming(false);
      // message counts changed (consume) or redelivery flags did (peek)
      await queryClient.invalidateQueries({ queryKey: ['queues', connId, vhost] });
    },
  });
  const start = () => (mode === 'consume' ? setConfirming(true) : fetch.mutate());
  const openStreamReader = () =>
    setSearch((params) => {
      params.set('tab', 'stream');
      params.set('queue', queueName);
      return params;
    });
  const canFetch = access.writable && !!queue && !unsupported && countValid && !fetch.isPending;

  return (
    <div className="messages-layout">
      <div className="messages-layout__main">
        <Panel
          title="Messages"
          meta={fetch.data ? `${fetch.data.messages.length} fetched` : undefined}
          flush
        >
          {fetch.isError && (
            <div className="panel__empty">
              <span className="field__error">{problemText(fetch.error)}</span>
            </div>
          )}
          {fetch.data ? (
            <MessageList
              messages={fetch.data.messages}
              moveBackHref={(to) =>
                `${sectionHref(connId, 'messages')}?${new URLSearchParams({ vhost, tab: 'move', queue: queueName, to })}`
              }
              emptyText="The queue has no ready messages."
              notice={
                fetch.data.mode === 'consume' && (
                  <p className="message-list__removed">
                    These messages were removed from the queue. This page holds the only copy until
                    you leave it.
                  </p>
                )
              }
            />
          ) : (
            <p className="panel__empty messages-empty">
              <Inbox /> Pick a queue and fetch messages to see them here.
            </p>
          )}
        </Panel>
      </div>

      <aside className="messages-layout__side">
        <Panel title="Fetch">
          <QueuePicker queues={queues.data} value={queueName} onChange={setQueueName} />
          <Field label="How many" hint={`1 to ${MAX_PEEK_COUNT}, oldest first.`}>
            <input
              className="input input--mono"
              type="number"
              min={1}
              max={MAX_PEEK_COUNT}
              value={count}
              aria-invalid={countValid ? undefined : true}
              onChange={(event) => setCount(event.target.valueAsNumber)}
            />
          </Field>
          <div className="segmented segmented--block" role="group" aria-label="Mode">
            {MODES.map((option) => (
              <button
                key={option.value}
                aria-pressed={mode === option.value}
                onClick={() => setMode(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {unsupported ? (
            <Notice tone="info" title="Not available for streams">
              <p>{unsupported}</p>
              <button className="btn btn--sm" onClick={openStreamReader}>
                <ScrollText /> Open in the stream reader
              </button>
            </Notice>
          ) : (
            <SideEffects effects={effects} />
          )}

          <button
            className={
              mode === 'consume'
                ? 'btn btn--danger publish-button'
                : 'btn btn--primary publish-button'
            }
            disabled={!canFetch}
            title={access.reason}
            onClick={start}
          >
            {fetch.isPending
              ? 'Fetching…'
              : mode === 'consume'
                ? 'Consume messages'
                : 'Peek messages'}
          </button>
          {!access.writable && (
            <p className="field__hint">
              {access.reason}. Peeking changes the queue, so it counts as a write.
            </p>
          )}
        </Panel>
      </aside>

      {confirming && (
        <ConfirmDialog
          options={{
            title: `Remove up to ${count} messages from ${queueName}?`,
            body: <p>They are acknowledged and deleted. Only this page will have seen them.</p>,
            confirmLabel: 'Consume and remove',
            danger: true,
            typeToConfirm: requiresTypedConfirmation(access.environment) ? queueName : undefined,
          }}
          busy={fetch.isPending}
          error={fetch.isError ? problemText(fetch.error) : undefined}
          onConfirm={() => fetch.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
