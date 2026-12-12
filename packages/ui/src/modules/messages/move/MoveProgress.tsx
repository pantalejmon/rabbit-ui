import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MoveResult } from '@rabbit-ui/core/messages/contract.dto';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { explainShovelReason } from '@rabbit-ui/core/shovels/reasons.logic';
import { problemText } from '@platform/api/http.util';
import { brokerApi } from '@platform/api/broker.api';
import { Notice } from '@platform/ui/Notice';
import { shovelsApi } from '@modules/shovels/shovels.api';
import type { JSX } from 'react';

const PROGRESS_POLL_MS = 2_000;

/**
 * Follows a move: the shovel deletes itself when it is done, so "gone" means finished.
 * A shovel that stops with an error stays – then it can be removed from here.
 */
export function MoveProgress({
  connId,
  vhost,
  queue,
  move,
}: {
  connId: string;
  vhost: string;
  queue: string;
  move: MoveResult;
}): JSX.Element {
  const queryClient = useQueryClient();
  const isOurs = (shovelRow: ShovelRow) =>
    shovelRow.vhost === vhost && shovelRow.name === move.shovel;
  const shovels = useQuery({
    queryKey: ['shovels', connId],
    queryFn: () => shovelsApi.list(connId),
    // stop polling once the shovel is gone (done) or terminated (needs the user)
    refetchInterval: (query) => {
      const ours = query.state.data?.rows.find(isOurs);
      return query.state.data && (!ours || ours.state === 'terminated') ? false : PROGRESS_POLL_MS;
    },
  });
  const row = shovels.data?.rows.find(isOurs);
  const gone = shovels.data !== undefined && !row;
  const source = useQuery({
    queryKey: ['queue', connId, vhost, queue],
    queryFn: () => brokerApi.queue(connId, vhost, queue),
    refetchInterval: gone ? false : PROGRESS_POLL_MS,
  });
  useEffect(() => {
    if (gone) {
      // the queue list elsewhere on the page shows stale counts otherwise
      void queryClient.invalidateQueries({ queryKey: ['queues', connId, vhost] });
    }
  }, [gone, queryClient, connId, vhost]);
  const remove = useMutation({
    mutationFn: () => shovelsApi.remove(connId, vhost, move.shovel),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shovels', connId] }),
  });

  const left = source.data?.messages_ready;
  if (row?.state === 'terminated') {
    const reason = row.status?.reason;
    return (
      <Notice tone="err" title="The move stopped">
        <p>{explainShovelReason(reason)?.title ?? reason ?? 'The shovel terminated.'}</p>
        <p>
          Messages already moved stay moved; the rest are still in <code>{queue}</code>.
        </p>
        <button className="btn btn--sm" disabled={remove.isPending} onClick={() => remove.mutate()}>
          Remove shovel <code>{move.shovel}</code>
        </button>
        {remove.isError && <p className="field__error">{problemText(remove.error)}</p>}
      </Notice>
    );
  }
  if (gone) {
    return (
      <Notice tone="ok" title="Move finished">
        <p>
          The shovel moved the messages and deleted itself.
          {left !== undefined &&
            ` ${queue} now has ${left} ready messages (statistics lag a few seconds).`}
        </p>
      </Notice>
    );
  }
  return (
    <p className="field__hint" role="status">
      Moving about {move.messages} messages with shovel <code>{move.shovel}</code>…
      {left !== undefined && ` ${left} still in ${queue}.`}
    </p>
  );
}
