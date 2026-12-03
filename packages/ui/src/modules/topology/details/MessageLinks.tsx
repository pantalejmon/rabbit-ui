import { Link } from 'wouter';
import { Inbox, Send } from 'lucide-react';
import type { TopologyNode } from '@rabbit-ui/core/topology/model';
import { sectionHref } from '@platform/shell/navigation';

/** Shortcuts into the Messages page, pre-filled for this exchange or queue. */
export function MessageLinks({ connId, node }: { connId: string; node: TopologyNode }) {
  if (node.missing || (node.kind !== 'exchange' && node.kind !== 'queue')) {
    return null;
  }
  const href = (params: Record<string, string>) =>
    `${sectionHref(connId, 'messages')}?${new URLSearchParams({ vhost: node.vhost, ...params })}`;

  if (node.kind === 'exchange') {
    return node.internal ? null : (
      <div className="topo__panel-actions">
        <Link className="btn btn--sm" href={href({ tab: 'publish', exchange: node.name })}>
          <Send /> Publish a message here
        </Link>
      </div>
    );
  }
  return node.type === 'stream' ? null : (
    <div className="topo__panel-actions">
      <Link className="btn btn--sm" href={href({ tab: 'peek', queue: node.name })}>
        <Inbox /> Peek messages
      </Link>
    </div>
  );
}
