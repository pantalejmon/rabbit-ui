import { sectionHref } from '@platform/shell/navigation.logic';
import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { ArrowRightLeft, Inbox, Radio, ScrollText, Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { useAccess } from '@platform/connections/useAccess';
import type { JSX } from 'react';

interface MessageLink {
  /** Unset: reading changes nothing and needs no write access. */
  action?: GuardedAction;
  params: Record<string, string>;
  icon: ReactNode;
  label: string;
}

function linksFor(node: TopologyNode): MessageLink[] {
  if (node.kind === 'exchange') {
    return node.internal
      ? []
      : [
          {
            action: 'message.publish',
            params: { tab: 'publish', exchange: node.name },
            icon: <Send />,
            label: 'Publish a message here',
          },
          {
            action: 'message.tail',
            params: { tab: 'tail', exchange: node.name },
            icon: <Radio />,
            label: 'Live tail',
          },
        ];
  }
  if (node.type === 'stream') {
    // reading a stream changes nothing, so it is offered even where writes are not
    return [
      {
        params: { tab: 'stream', queue: node.name },
        icon: <ScrollText />,
        label: 'Read stream',
      },
    ];
  }
  return [
    {
      action: 'message.peek',
      params: { tab: 'peek', queue: node.name },
      icon: <Inbox />,
      label: 'Peek messages',
    },
    {
      action: 'message.move',
      params: { tab: 'move', queue: node.name },
      icon: <ArrowRightLeft />,
      label: 'Move messages',
    },
  ];
}

/**
 * Shortcuts into the Messages page, pre-filled for this exchange or queue – only those the user
 * may run here; when none is left, one line says why instead of offering actions that refuse.
 */
export function MessageLinks({
  connId,
  node,
}: {
  connId: string;
  node: TopologyNode;
}): JSX.Element | null {
  const access = useAccess(connId);
  if (node.missing || (node.kind !== 'exchange' && node.kind !== 'queue')) {
    return null;
  }
  const all = linksFor(node);
  const allowed = all.filter(
    (messageLink) => !messageLink.action || access.write(messageLink.action).writable,
  );
  if (all.length === 0) {
    return null;
  }
  if (allowed.length === 0) {
    const guarded = all.find((messageLink) => messageLink.action)?.action;
    const reason = guarded && access.write(guarded).reason;
    return reason ? (
      <div className="topo__panel-actions">
        <p className="field__hint">{reason} – no message tools here.</p>
      </div>
    ) : null;
  }
  const href = (params: Record<string, string>) =>
    `${sectionHref(connId, 'messages')}?${new URLSearchParams({ vhost: node.vhost, ...params })}`;
  return (
    <div className="topo__panel-actions">
      {allowed.map((messageLink) => (
        <Link key={messageLink.label} className="btn btn--sm" href={href(messageLink.params)}>
          {messageLink.icon} {messageLink.label}
        </Link>
      ))}
    </div>
  );
}
