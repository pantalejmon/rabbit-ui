import { useVhosts } from '@platform/connections/useVhosts';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { exchangeId, queueId } from '@rabbit-ui/core/topology/model.logic';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';
import { CreateExchangeDrawer } from './CreateExchangeDrawer';
import { CreateQueueDrawer } from './CreateQueueDrawer';
import type { CreateKind } from './create-object.dto';
import type { JSX } from 'react';

const QUEUE_KINDS: ReadonlySet<string> = new Set(['classic', 'quorum', 'stream']);

/** Opens the right drawer and reports the id of the created node. */
export function CreateObject({
  kind,
  connId,
  vhost,
  exchangeTypes,
  exchanges,
  onClose,
  onCreated,
}: {
  kind: CreateKind;
  connId: string;
  vhost: string;
  exchangeTypes: string[];
  exchanges: TopologyNode[];
  onClose: () => void;
  onCreated: (nodeId: string) => void;
}): JSX.Element {
  const vhosts = useVhosts(connId);
  // a new queue starts with the vhost's default queue type
  const vhostDefault =
    vhosts.data?.find((candidate) => candidate.name === vhost)?.default_queue_type ?? 'classic';
  const defaultKind = (QUEUE_KINDS.has(vhostDefault) ? vhostDefault : 'classic') as QueueKind;
  if (kind === 'exchange') {
    return (
      <CreateExchangeDrawer
        connId={connId}
        vhost={vhost}
        exchangeTypes={exchangeTypes}
        exchanges={exchanges}
        onClose={onClose}
        onCreated={(name) => onCreated(exchangeId(vhost, name))}
      />
    );
  }
  return (
    <CreateQueueDrawer
      connId={connId}
      vhost={vhost}
      defaultKind={defaultKind}
      exchanges={exchanges}
      onClose={onClose}
      onCreated={(name) => onCreated(queueId(vhost, name))}
    />
  );
}
