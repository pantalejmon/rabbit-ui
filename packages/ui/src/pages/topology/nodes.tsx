import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { displayName, isCollapsed, type NodeStats, type TopologyNode } from '@rabbit-ui/core';
import { fmtCompact, fmtRate } from '../../lib/format';
import { useCanvas } from './context';
import { useNodeStats } from './stream';

export const NODE_SIZE = {
  exchange: { width: 220, height: 62 },
  queue: { width: 244, height: 74 },
  remote: { width: 232, height: 66 },
} as const;

export type GraphNode = Node<{ node: TopologyNode }, 'exchange' | 'queue' | 'remote'>;

function compact(n: number | undefined) {
  const f = fmtCompact(n ?? 0);
  return `${f.value}${f.unit}`;
}

/** Health of a queue at a glance – drives the left bar colour. */
export function queueHealth(s: NodeStats | undefined): 'ok' | 'warn' | 'err' {
  if (!s) return 'ok';
  if (s.state && !['running', 'idle', 'minority', undefined].includes(s.state)) return 'err';
  if ((s.messages ?? 0) > 0 && (s.consumers ?? 0) === 0) return 'warn';
  return 'ok';
}

function flags(n: TopologyNode): Array<{ label: string; tone?: 'warn' | 'err'; title: string }> {
  const out: Array<{ label: string; tone?: 'warn' | 'err'; title: string }> = [];
  const a = n.arguments;
  const p = n.effectivePolicy;
  if (n.kind === 'queue') {
    if ('x-dead-letter-exchange' in a || 'dead-letter-exchange' in p)
      out.push({ label: 'dlx', title: 'Dead-lettering configured' });
    if ('x-message-ttl' in a || 'message-ttl' in p)
      out.push({ label: 'ttl', title: 'Message TTL' });
    if (
      'x-max-length' in a ||
      'max-length' in p ||
      'x-max-length-bytes' in a ||
      'max-length-bytes' in p
    )
      out.push({ label: 'max', title: 'Length limit' });
    if (n.exclusive) out.push({ label: 'excl', title: 'Exclusive' });
    if (n.autoDelete) out.push({ label: 'ad', title: 'Auto-delete' });
    if (!n.durable) out.push({ label: 'tmp', tone: 'warn', title: 'Not durable' });
  } else {
    if (n.internal) out.push({ label: 'int', title: 'Internal – clients cannot publish to it' });
    if ('alternate-exchange' in a || 'alternate-exchange' in p)
      out.push({ label: 'ae', title: 'Alternate exchange configured' });
    if (n.autoDelete) out.push({ label: 'ad', title: 'Auto-delete' });
  }
  if (n.missing)
    out.push({ label: 'missing', tone: 'err', title: 'Referenced but does not exist' });
  return out;
}

function Shell({
  node,
  className,
  size,
  children,
}: {
  node: TopologyNode;
  className: string;
  size: { width: number; height: number };
  children: React.ReactNode;
}) {
  const { highlight } = useCanvas();
  const dim = highlight ? !highlight.nodes.has(node.id) : false;
  const hit = highlight ? highlight.nodes.has(node.id) && highlight.edges.size > 0 : false;
  return (
    <div
      className={`tnode ${className}`}
      style={{ '--w': `${size.width}px`, '--h': `${size.height}px` } as React.CSSProperties}
      data-dim={dim}
      data-hit={hit}
    >
      {/* Connectable only in edit mode (ReactFlow nodesConnectable); bindings start at exchanges. */}
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={node.kind !== 'remote' && !node.missing ? undefined : false}
      />
      <div className="tnode__bar" />
      <div className="tnode__body">{children}</div>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={
          node.kind === 'exchange' && node.name !== '' && !node.missing ? undefined : false
        }
      />
    </div>
  );
}

function Head({ node, kind }: { node: TopologyNode; kind: string }) {
  const group = isCollapsed(node) ? node.group.memberIds.length : 0;
  return (
    <div className="tnode__head">
      <span className="tnode__kind">{kind}</span>
      {group > 0 && (
        <span className="tnode__kind" style={{ color: 'var(--accent)' }}>
          ×{group}
        </span>
      )}
      <span className="tnode__flags">
        {flags(node).map((f) => (
          <span
            key={f.label}
            className={`tnode__flag${f.tone ? ` tnode__flag--${f.tone}` : ''}`}
            title={f.title}
          >
            {f.label}
          </span>
        ))}
      </span>
    </div>
  );
}

export const ExchangeNode = memo(function ExchangeNode({ data }: NodeProps<GraphNode>) {
  const n = data.node;
  const { store, ratesAvailable } = useCanvas();
  const s = useNodeStats(store, n.id);
  const cls = [
    'tnode--exchange',
    n.builtin && 'tnode--builtin',
    n.missing && 'tnode--missing',
    isCollapsed(n) && 'tnode--group',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Shell node={n} className={cls} size={NODE_SIZE.exchange}>
      <Head node={n} kind={n.missing ? 'exchange' : n.type} />
      <div className="tnode__name" title={displayName(n)}>
        {displayName(n)}
      </div>
      {!n.missing && ratesAvailable && (
        <div className="tnode__metrics">
          <span title="publish in">
            in <b>{fmtRate(s?.publishIn ?? 0)}</b>
          </span>
          <span title="routed out">
            out <b>{fmtRate(s?.publishOut ?? 0)}</b>
          </span>
        </div>
      )}
    </Shell>
  );
});

export const QueueNode = memo(function QueueNode({ data }: NodeProps<GraphNode>) {
  const n = data.node;
  const { store } = useCanvas();
  const s = useNodeStats(store, n.id);
  const health = queueHealth(s);
  const total = s?.messages ?? 0;
  const readyPct = total ? ((s?.ready ?? 0) / total) * 100 : 0;
  const unackedPct = total ? ((s?.unacked ?? 0) / total) * 100 : 0;
  const cls = [
    'tnode--queue',
    health !== 'ok' && `tnode--${health}`,
    isCollapsed(n) && 'tnode--group',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Shell node={n} className={cls} size={NODE_SIZE.queue}>
      <Head node={n} kind={n.type} />
      <div className="tnode__name" title={n.name}>
        {n.name}
      </div>
      <div className="tnode__metrics">
        <span title="messages (ready + unacked)">
          msg <b>{compact(total)}</b>
        </span>
        <span title="consumers" className={health === 'warn' ? 'warn' : undefined}>
          cons <b className={health === 'warn' ? 'warn' : undefined}>{s?.consumers ?? 0}</b>
        </span>
        {(s?.publishIn ?? 0) > 0 && (
          <span title="incoming rate">
            ▸ <b>{fmtRate(s?.publishIn)}</b>
          </span>
        )}
      </div>
      <div className="tnode__fill" title="ready / unacked">
        <span style={{ left: 0, width: `${readyPct}%`, background: 'var(--text-2)' }} />
        <span
          style={{ left: `${readyPct}%`, width: `${unackedPct}%`, background: 'var(--info)' }}
        />
      </div>
    </Shell>
  );
});

/** Shovel endpoint outside this vhost – another vhost or another broker. */
export const RemoteNode = memo(function RemoteNode({ data }: NodeProps<GraphNode>) {
  const n = data.node;
  const r = n.remote!;
  return (
    <Shell node={n} className="tnode--remote" size={NODE_SIZE.remote}>
      <div className="tnode__head">
        <span className="tnode__kind">remote {r.object}</span>
        {r.note && (
          <span className="tnode__flags">
            <span className="tnode__flag tnode__flag--warn" title="The shovel declares it on start">
              {r.note}
            </span>
          </span>
        )}
      </div>
      <div className="tnode__name" title={displayName(n)}>
        {displayName(n)}
      </div>
      <div className="tnode__metrics" title={`${r.host} · vhost ${r.vhost}`}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {r.host} · vhost <b>{r.vhost}</b>
        </span>
      </div>
    </Shell>
  );
});

export const nodeTypes = { exchange: ExchangeNode, queue: QueueNode, remote: RemoteNode };
