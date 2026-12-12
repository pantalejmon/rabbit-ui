import { brokerApi } from '@platform/api/broker.api';
import { problemText } from '@platform/api/http.util';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Panel } from '@platform/ui/Panel';
import type { MoveDestination } from '@rabbit-ui/core/messages/move.dto';
import { deadLetterSources } from '@rabbit-ui/core/messages/move.logic';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { messagesApi } from '../messages.api';
import { useTopologySnapshot } from '../useTopologySnapshot';
import { QueuePicker } from '../viewer/QueuePicker';
import { DestinationFields } from './DestinationFields';
import { MoveProgress } from './MoveProgress';
import type { JSX } from 'react';

const destinationText = (moveDestination: MoveDestination) =>
  moveDestination.kind === 'queue'
    ? `queue ${moveDestination.queue}`
    : `exchange ${moveDestination.exchange}`;

/** Moves the messages of one queue elsewhere – typically a dead-letter queue back to its origin. */
export function MovePanel({
  connId,
  vhost,
  initialQueue,
  initialDestination,
}: {
  connId: string;
  vhost: string;
  initialQueue: string | undefined;
  /** A queue to move to, e.g. where a dead-lettered message came from (`?to=`). */
  initialDestination?: string | undefined;
}): JSX.Element {
  const access = useWriteAccess(connId, 'message.move');
  const shovels = useCapabilities(connId).data?.features['shovels.manage'];
  const [queueName, setQueueName] = useState(initialQueue ?? '');
  const [destination, setDestination] = useState<MoveDestination>({
    kind: 'queue',
    queue: initialDestination ?? '',
  });
  const [confirming, setConfirming] = useState(false);

  const queues = useQuery({
    queryKey: ['queues', connId, vhost],
    queryFn: () => brokerApi.queues(connId, vhost),
  });
  const exchanges = useQuery({
    queryKey: ['exchanges', connId, vhost],
    queryFn: () => brokerApi.exchanges(connId, vhost),
  });
  const topology = useTopologySnapshot(connId, vhost);
  const queue = queues.data?.find((queue) => queue.name === queueName);
  const sources = queue && topology.data ? deadLetterSources(topology.data, vhost, queue.name) : [];

  const move = useMutation({
    mutationFn: () => messagesApi.move(connId, { vhost, queue: queueName, destination }),
    onSettled: () => setConfirming(false),
  });

  const destinationSet =
    destination.kind === 'queue' ? destination.queue !== '' : destination.exchange !== '';
  const blocked = access.reason ?? (shovels?.status === 'unavailable' ? shovels.note : undefined);
  const canMove =
    !blocked && !!queue && queue.type !== 'stream' && destinationSet && !move.isPending;

  return (
    <div className="messages-layout messages-layout--narrow">
      <Panel title="Move messages" className="messages-layout__main">
        <QueuePicker
          label="From queue"
          queues={queues.data}
          value={queueName}
          onChange={setQueueName}
        />
        {sources.length === 1 && (
          <button
            className="btn btn--sm"
            onClick={() => setDestination({ kind: 'queue', queue: sources[0]! })}
          >
            <Undo2 /> Replay to {sources[0]}, where these messages were dead-lettered from
          </button>
        )}
        {sources.length > 1 && (
          <div className="move-sources">
            <p className="field__hint">
              Several queues dead-letter into this one, so there is no single original. Replay to:
            </p>
            <div className="move-sources__list">
              {sources.map((source) => (
                <button
                  key={source}
                  className="btn btn--sm"
                  aria-pressed={destination.kind === 'queue' && destination.queue === source}
                  onClick={() => setDestination({ kind: 'queue', queue: source })}
                >
                  <Undo2 /> <span className="mono">{source}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <DestinationFields
          value={destination}
          queues={queues.data}
          exchanges={exchanges.data}
          onChange={setDestination}
        />
        <ul className="side-effects" aria-label="What happens">
          <li className="side-effects__item side-effects__item--warn">
            Moves the messages ready in the queue now; later ones stay. Consumers attached to it may
            take some first.
          </li>
          <li className="side-effects__item">
            Runs as a temporary shovel that deletes itself when done. Order, properties and headers
            (including x-death) are kept.
          </li>
        </ul>
        <button
          className="btn btn--primary publish-button"
          disabled={!canMove}
          title={blocked}
          onClick={() => setConfirming(true)}
        >
          <ArrowRightLeft /> Move messages
        </button>
        {blocked && <p className="field__hint">{blocked}</p>}
        {move.isError && <p className="field__error">{problemText(move.error)}</p>}
        {move.data && (
          <MoveProgress connId={connId} vhost={vhost} queue={queueName} move={move.data} />
        )}
      </Panel>

      {confirming && (
        <ConfirmDialog
          options={{
            title: `Move the messages of ${queueName}?`,
            body: (
              <p>
                About {queue?.messages_ready ?? 0} ready messages go to{' '}
                <code>{destinationText(destination)}</code>. Consumers there will process them.
              </p>
            ),
            confirmLabel: 'Move messages',
            typeToConfirm: requiresTypedConfirmation(access.environment) ? queueName : undefined,
          }}
          busy={move.isPending}
          onConfirm={() => move.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
