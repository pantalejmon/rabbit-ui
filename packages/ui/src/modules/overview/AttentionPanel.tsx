import { shovelKey } from '@modules/shovels/list/ShovelsTable';
import { focusHref } from '@modules/topology/useFocusParam';
import { problemOf } from '@platform/api/http.util';
import { fmtInt } from '@platform/format/format.util';
import { sectionHref } from '@platform/shell/navigation.logic';
import { Panel } from '@platform/ui/Panel';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Attention } from '@rabbit-ui/core/overview/attention.dto';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, Globe, Inbox, Waypoints } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { usePoll } from '@platform/shell/usePoll';
import { overviewApi } from './overview.api';
import type { JSX } from 'react';

/** The list reads every queue of the broker (~0.5 s on 6 000 queues): not more often than this. */
const ATTENTION_MIN_POLL_MS = 15_000;

interface Row {
  key: string;
  icon: ReactNode;
  href: string;
  name: string;
  vhost: string;
  detail: string;
}

function rowsOf(connId: string, attention: Attention): Row[] {
  const withVhost = (section: string, vhost: string, extra: Record<string, string> = {}) =>
    `${sectionHref(connId, section)}?${new URLSearchParams({ vhost, ...extra })}`;
  return [
    ...attention.down.items.map((queue) => ({
      key: `down:${queue.vhost}/${queue.name}`,
      icon: <CircleAlert className="text-err" aria-hidden />,
      href: focusHref(connId, queue.vhost, 'queue', queue.name),
      name: queue.name,
      vhost: queue.vhost,
      detail: `Queue ${queue.state}`,
    })),
    ...attention.shovels.items.map((shovel) => ({
      key: `shovel:${shovel.vhost}/${shovel.name}`,
      icon: <Waypoints className="text-err" aria-hidden />,
      href: withVhost('shovels', shovel.vhost, { shovel: shovelKey(shovel) }),
      name: shovel.name,
      vhost: shovel.vhost,
      detail: 'Shovel terminated',
    })),
    ...(attention.federation?.items ?? []).map((failedLink) => ({
      key: `link:${failedLink.vhost}/${failedLink.upstream}/${failedLink.object}`,
      icon: <Globe className="text-err" aria-hidden />,
      href: withVhost('federation', failedLink.vhost),
      name: `${failedLink.upstream} to ${failedLink.object}`,
      vhost: failedLink.vhost,
      detail: `Federation link ${failedLink.status}${failedLink.error ? `: ${failedLink.error}` : ''}`,
    })),
    ...attention.piling.items.map((queue) => ({
      key: `piling:${queue.vhost}/${queue.name}`,
      icon: <Inbox className="text-warn" aria-hidden />,
      href: focusHref(connId, queue.vhost, 'queue', queue.name),
      name: queue.name,
      vhost: queue.vhost,
      detail: `${fmtInt(queue.ready)} ready, no consumer`,
    })),
  ];
}

/** How many there are beyond the rows shown, per kind. */
function moreOf(attention: Attention): number {
  return [attention.down, attention.shovels, attention.piling, attention.federation].reduce(
    (sum, list) => sum + (list ? list.total - list.items.length : 0),
    0,
  );
}

/** What on the broker someone should look at, each a link to where it is – docs/topology.md. */
export function AttentionPanel({ connId }: { connId: string }): JSX.Element {
  const poll = usePoll();
  const attention = useQuery({
    queryKey: ['attention', connId],
    queryFn: () => overviewApi.attention(connId),
    refetchInterval: poll === false ? false : Math.max(poll, ATTENTION_MIN_POLL_MS),
    retry: false,
  });
  const rows = attention.data ? rowsOf(connId, attention.data) : [];
  const more = attention.data ? moreOf(attention.data) : 0;
  return (
    <Panel
      className="overview-grid__wide"
      title="Needs attention"
      meta={attention.data && (rows.length + more > 0 ? fmtInt(rows.length + more) : undefined)}
      flush
    >
      {attention.isError ? (
        <div className="panel__body">
          <ProblemNotice problem={problemOf(attention.error)} />
        </div>
      ) : !attention.data ? (
        <p className="panel__empty">Looking…</p>
      ) : rows.length === 0 ? (
        <p className="panel__empty">
          <StatusDot tone="ok" /> Nothing piling up or down: every queue with messages has a
          consumer, and no shovel or federation link has failed.
        </p>
      ) : (
        <ul className="attention-list">
          {rows.map((row) => (
            <li key={row.key}>
              <Link href={row.href} className="attention-list__row">
                {row.icon}
                <span className="mono attention-list__name">{row.name}</span>
                <span className="text-3 small">{row.vhost}</span>
                <span className="attention-list__detail">{row.detail}</span>
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li className="attention-list__more text-3 small">
              {fmtInt(more)} more – the lists show the {rows.length} worst.
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}
