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

function rowsOf(connId: string, a: Attention): Row[] {
  const withVhost = (section: string, vhost: string, extra: Record<string, string> = {}) =>
    `${sectionHref(connId, section)}?${new URLSearchParams({ vhost, ...extra })}`;
  return [
    ...a.down.items.map((q) => ({
      key: `down:${q.vhost}/${q.name}`,
      icon: <CircleAlert className="text-err" aria-hidden />,
      href: focusHref(connId, q.vhost, 'queue', q.name),
      name: q.name,
      vhost: q.vhost,
      detail: `Queue ${q.state}`,
    })),
    ...a.shovels.items.map((s) => ({
      key: `shovel:${s.vhost}/${s.name}`,
      icon: <Waypoints className="text-err" aria-hidden />,
      href: withVhost('shovels', s.vhost, { shovel: shovelKey(s) }),
      name: s.name,
      vhost: s.vhost,
      detail: 'Shovel terminated',
    })),
    ...(a.federation?.items ?? []).map((l) => ({
      key: `link:${l.vhost}/${l.upstream}/${l.object}`,
      icon: <Globe className="text-err" aria-hidden />,
      href: withVhost('federation', l.vhost),
      name: `${l.upstream} to ${l.object}`,
      vhost: l.vhost,
      detail: `Federation link ${l.status}${l.error ? `: ${l.error}` : ''}`,
    })),
    ...a.piling.items.map((q) => ({
      key: `piling:${q.vhost}/${q.name}`,
      icon: <Inbox className="text-warn" aria-hidden />,
      href: focusHref(connId, q.vhost, 'queue', q.name),
      name: q.name,
      vhost: q.vhost,
      detail: `${fmtInt(q.ready)} ready, no consumer`,
    })),
  ];
}

/** How many there are beyond the rows shown, per kind. */
function moreOf(a: Attention): number {
  return [a.down, a.shovels, a.piling, a.federation].reduce(
    (sum, l) => sum + (l ? l.total - l.items.length : 0),
    0,
  );
}

/** What on the broker someone should look at, each a link to where it is – docs/topology.md. */
export function AttentionPanel({ connId }: { connId: string }) {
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
          {rows.map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="attention-list__row">
                {r.icon}
                <span className="mono attention-list__name">{r.name}</span>
                <span className="text-3 small">{r.vhost}</span>
                <span className="attention-list__detail">{r.detail}</span>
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
