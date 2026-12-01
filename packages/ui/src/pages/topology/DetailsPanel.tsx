import { useQuery } from '@tanstack/react-query';
import { Crosshair, FlaskConical, X } from 'lucide-react';
import {
  displayName,
  isCollapsed,
  type Arguments,
  type Direction,
  type Topology,
  type TopologyEdge,
  type TopologyNode,
} from '@rabbit-ui/core';
import { Link } from 'wouter';
import { api } from '../../lib/api';
import { fmtInt, fmtRate } from '../../lib/format';
import { Led, Tag } from '../../components/primitives';
import { queueHealth } from './nodes';
import { DangerZone } from './DangerZone';
import { Sparkline } from './Sparkline';
import { useNodeStats, useStatsVersion, type StatsStore } from './stream';

export interface FocusState {
  nodeId: string;
  depth: number;
  direction: Direction;
}

export function DetailsPanel({
  connId,
  topology,
  nodeId,
  edgeId,
  store,
  focus,
  onFocus,
  onSelectNode,
  onSimulate,
  onClose,
  access,
}: {
  access: { writable: boolean; environment?: string | undefined };
  connId: string;
  topology: Topology;
  nodeId: string | undefined;
  edgeId: string | undefined;
  store: StatsStore;
  focus: FocusState | null;
  onFocus: (f: FocusState | null) => void;
  onSelectNode: (id: string) => void;
  onSimulate: (exchangeId: string) => void;
  onClose: () => void;
}) {
  const node = nodeId ? topology.nodes.find((n) => n.id === nodeId) : undefined;
  const edge = edgeId ? topology.edges.find((e) => e.id === edgeId) : undefined;
  const byId = new Map(topology.nodes.map((n) => [n.id, n]));

  return (
    <aside className="topo__panel" aria-label="Details">
      <header className="topo__panel-head">
        <div className="topo__panel-title">
          {node && (
            <>
              <div className="chips">
                <Tag tone={node.kind === 'exchange' ? 'accent' : undefined}>{node.kind}</Tag>
                <Tag plain>{node.type}</Tag>
                {node.missing && <Tag tone="err">missing</Tag>}
              </div>
              <h2>{displayName(node)}</h2>
              <span className="faint mono" style={{ fontSize: 'var(--fs-xs)' }}>
                vhost {node.vhost}
              </span>
            </>
          )}
          {edge && (
            <>
              <Tag
                tone={
                  edge.kind === 'dead-letter'
                    ? 'err'
                    : edge.kind === 'alternate'
                      ? 'warn'
                      : undefined
                }
              >
                {edge.kind}
              </Tag>
              <h2 style={{ fontSize: 'var(--fs-md)' }}>
                {displayName(byId.get(edge.source)!)} → {displayName(byId.get(edge.target)!)}
              </h2>
            </>
          )}
        </div>
        <button
          className="btn btn--ghost btn--icon btn--sm"
          onClick={onClose}
          aria-label="Close details"
        >
          <X size={14} />
        </button>
      </header>
      <div className="topo__panel-body">
        {node && (
          <NodeDetails
            connId={connId}
            node={node}
            topology={topology}
            byId={byId}
            store={store}
            focus={focus}
            onFocus={onFocus}
            onSelectNode={onSelectNode}
            onSimulate={onSimulate}
          />
        )}
        {edge && (
          <EdgeDetails connId={connId} edge={edge} byId={byId} onSelectNode={onSelectNode} />
        )}
        {access.writable && (
          <DangerZone
            connId={connId}
            environment={access.environment}
            node={node}
            edge={edge}
            byId={byId}
            onDone={onClose}
          />
        )}
      </div>
    </aside>
  );
}

function NodeDetails({
  connId,
  node,
  topology,
  byId,
  store,
  focus,
  onFocus,
  onSelectNode,
  onSimulate,
}: {
  connId: string;
  node: TopologyNode;
  topology: Topology;
  byId: Map<string, TopologyNode>;
  store: StatsStore;
  focus: FocusState | null;
  onFocus: (f: FocusState | null) => void;
  onSelectNode: (id: string) => void;
  onSimulate: (exchangeId: string) => void;
}) {
  const incoming = topology.edges.filter((e) => e.target === node.id);
  const outgoing = topology.edges.filter((e) => e.source === node.id);
  const focused = focus?.nodeId === node.id;
  const group = isCollapsed(node) ? node.group : undefined;

  return (
    <>
      <section className="topo__section">
        <div className="label">
          <span>Focus</span>
          {focused && <span style={{ color: 'var(--accent)' }}>active</span>}
        </div>
        <div className="focus-row">
          <div className="segmented" role="group" aria-label="Focus depth">
            {[1, 2, 3].map((d) => (
              <button
                key={d}
                aria-pressed={focused && focus.depth === d}
                onClick={() =>
                  onFocus({ nodeId: node.id, depth: d, direction: focus?.direction ?? 'both' })
                }
              >
                {d} hop{d > 1 ? 's' : ''}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Focus direction">
            {(['upstream', 'both', 'downstream'] as const).map((d) => (
              <button
                key={d}
                aria-pressed={focused && focus.direction === d}
                onClick={() => onFocus({ nodeId: node.id, depth: focus?.depth ?? 2, direction: d })}
              >
                {d === 'upstream' ? '← up' : d === 'downstream' ? 'down →' : 'both'}
              </button>
            ))}
          </div>
          {focused && (
            <button className="btn btn--sm btn--ghost" onClick={() => onFocus(null)}>
              <Crosshair size={12} /> Clear
            </button>
          )}
        </div>
        {node.kind === 'exchange' && !node.missing && (
          <button
            className="btn btn--sm"
            style={{ marginTop: 'var(--space-3)' }}
            onClick={() => onSimulate(node.id)}
          >
            <FlaskConical size={12} /> Simulate a message from here
          </button>
        )}
      </section>

      {node.kind === 'queue' && <QueueStats node={node} store={store} />}
      {node.kind === 'exchange' && !node.missing && <ExchangeStats node={node} store={store} />}

      {group && (
        <section className="topo__section">
          <div className="label">
            <span>Group members</span>
            <span>{group.memberIds.length}</span>
          </div>
          <div className="edge-list">
            {group.memberIds.map((id) => (
              <button key={id} onClick={() => onSelectNode(id)}>
                <span />
                <span className="nm">{decodeURIComponent(id.split('/').slice(1).join('/'))}</span>
                <span />
              </button>
            ))}
          </div>
        </section>
      )}

      <EdgeList
        title="Incoming"
        edges={incoming}
        byId={byId}
        other={(e) => e.source}
        onSelectNode={onSelectNode}
      />
      <EdgeList
        title="Outgoing"
        edges={outgoing}
        byId={byId}
        other={(e) => e.target}
        onSelectNode={onSelectNode}
      />

      {node.remote && (
        <section className="topo__section">
          <div className="label">
            <span>Remote endpoint</span>
          </div>
          <table className="args">
            <tbody>
              <tr>
                <td>broker</td>
                <td>{node.remote.host}</td>
              </tr>
              <tr>
                <td>vhost</td>
                <td>{node.remote.vhost}</td>
              </tr>
              <tr>
                <td>{node.remote.object}</td>
                <td>{displayName(node)}</td>
              </tr>
            </tbody>
          </table>
          {node.remote.note && (
            <p className="faint" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--space-2)' }}>
              Does not exist yet – the shovel declares it when it starts.
            </p>
          )}
        </section>
      )}

      {!group && !node.missing && !node.remote && (
        <section className="topo__section">
          <div className="label">
            <span>Properties</span>
          </div>
          <table className="args">
            <tbody>
              <tr>
                <td>durable</td>
                <td>{String(node.durable)}</td>
              </tr>
              <tr>
                <td>auto-delete</td>
                <td>{String(node.autoDelete)}</td>
              </tr>
              {node.kind === 'queue' && (
                <tr>
                  <td>exclusive</td>
                  <td>{String(node.exclusive ?? false)}</td>
                </tr>
              )}
              {node.kind === 'exchange' && (
                <tr>
                  <td>internal</td>
                  <td>{String(node.internal ?? false)}</td>
                </tr>
              )}
              {node.node && (
                <tr>
                  <td>{node.members ? 'leader' : 'node'}</td>
                  <td>{node.node}</td>
                </tr>
              )}
              {node.members && (
                <tr>
                  <td>members</td>
                  <td>{node.members.join(', ')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      <ArgsSection title="Arguments" args={node.arguments} />
      {(node.policy || node.operatorPolicy || Object.keys(node.effectivePolicy).length > 0) && (
        <ArgsSection
          title="Effective policy"
          meta={[node.policy, node.operatorPolicy && `op: ${node.operatorPolicy}`]
            .filter(Boolean)
            .join(' · ')}
          args={node.effectivePolicy}
          shadowed={node.arguments}
        />
      )}

      {node.kind === 'queue' && !group && <Consumers connId={connId} node={node} />}
    </>
  );
}

function QueueStats({ node, store }: { node: TopologyNode; store: StatsStore }) {
  const s = useNodeStats(store, node.id);
  useStatsVersion(store);
  const h = store.historyOf(node.id);
  const health = queueHealth(s);
  return (
    <section className="topo__section">
      <div className="label">
        <span>Live</span>
        <span>
          <Led tone={health === 'ok' ? 'ok' : health} /> {s?.state ?? ''}
        </span>
      </div>
      <div className="mini-stats">
        <div>
          <span className="label">total</span>
          <b>{fmtInt(s?.messages)}</b>
        </div>
        <div>
          <span className="label">ready</span>
          <b>{fmtInt(s?.ready)}</b>
        </div>
        <div>
          <span className="label">unacked</span>
          <b>{fmtInt(s?.unacked)}</b>
        </div>
        <div>
          <span className="label">consumers</span>
          <b style={health === 'warn' ? { color: 'var(--warn)' } : undefined}>
            {fmtInt(s?.consumers)}
          </b>
        </div>
      </div>
      {health === 'warn' && (
        <p className="faint" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--space-2)' }}>
          Messages are waiting but no consumer is attached.
        </p>
      )}
      <div className="label" style={{ marginTop: 'var(--space-3)' }}>
        <span>Messages · last {h?.messages.length ?? 0} samples</span>
      </div>
      <Sparkline values={h?.messages ?? []} label="Messages over time" />
      <div
        className="label"
        style={{ marginTop: 'var(--space-2)', display: 'flex', justifyContent: 'space-between' }}
      >
        <span>in {fmtRate(s?.publishIn)}</span>
        <span>deliver {fmtRate(s?.deliver)}</span>
        <span>ack {fmtRate(s?.ack)}</span>
      </div>
    </section>
  );
}

function ExchangeStats({ node, store }: { node: TopologyNode; store: StatsStore }) {
  const s = useNodeStats(store, node.id);
  useStatsVersion(store);
  const h = store.historyOf(node.id);
  if (!s) return null;
  return (
    <section className="topo__section">
      <div className="label">
        <span>Publish rate</span>
        <span>
          in {fmtRate(s.publishIn)} · out {fmtRate(s.publishOut)}
        </span>
      </div>
      <Sparkline values={h?.publishIn ?? []} label="Publish rate over time" />
    </section>
  );
}

function EdgeList({
  title,
  edges,
  byId,
  other,
  onSelectNode,
}: {
  title: string;
  edges: TopologyEdge[];
  byId: Map<string, TopologyNode>;
  other: (e: TopologyEdge) => string;
  onSelectNode: (id: string) => void;
}) {
  if (edges.length === 0) return null;
  return (
    <section className="topo__section">
      <div className="label">
        <span>{title}</span>
        <span>{edges.length}</span>
      </div>
      <div className="edge-list">
        {edges.map((e) => {
          const n = byId.get(other(e));
          return (
            <button key={e.id} onClick={() => n && onSelectNode(n.id)}>
              <EdgeGlyph kind={e.kind} />
              <span className="nm">{n ? displayName(n) : '?'}</span>
              <span className="rk">
                {e.kind === 'binding' ? e.routingKey || (e.arguments ? 'headers' : '—') : e.kind}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function EdgeGlyph({ kind }: { kind: TopologyEdge['kind'] }) {
  const stroke = {
    binding: 'var(--text-3)',
    'dead-letter': 'var(--err)',
    alternate: 'var(--warn)',
    shovel: 'var(--info)',
  }[kind];
  const dash = { binding: undefined, 'dead-letter': '4 3', alternate: '1.5 3', shovel: '6 2' }[
    kind
  ];
  return (
    <svg width="16" height="8" aria-hidden>
      <path
        d="M0 4 H16"
        stroke={stroke}
        strokeWidth={kind === 'shovel' ? 2 : 1.5}
        strokeDasharray={dash}
      />
    </svg>
  );
}

function ArgsSection({
  title,
  args,
  meta,
  shadowed,
}: {
  title: string;
  args: Arguments;
  meta?: string;
  /** Queue/exchange arguments win over policy keys – mark those as shadowed. */
  shadowed?: Arguments;
}) {
  const entries = Object.entries(args);
  if (entries.length === 0) return null;
  const shadowKey = (k: string) => (shadowed ? `x-${k}` in shadowed || k in shadowed : false);
  return (
    <section className="topo__section">
      <div className="label">
        <span>{title}</span>
        {meta && <span>{meta}</span>}
      </div>
      <table className="args">
        <tbody>
          {entries.map(([k, v]) => (
            <tr
              key={k}
              style={shadowKey(k) ? { opacity: 0.5 } : undefined}
              title={shadowKey(k) ? 'Overridden by an argument' : undefined}
            >
              <td>{k}</td>
              <td>
                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                {shadowKey(k) && <span className="origin">overridden</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Consumers({ connId, node }: { connId: string; node: TopologyNode }) {
  const q = useQuery({
    queryKey: ['queue', connId, node.vhost, node.name],
    queryFn: () => api.queue(connId, node.vhost, node.name),
    refetchInterval: 10_000,
  });
  const list = q.data?.consumer_details ?? [];
  return (
    <section className="topo__section">
      <div className="label">
        <span>Consumers</span>
        <span>{q.data ? list.length : '…'}</span>
      </div>
      {list.length === 0 && q.data && (
        <span className="faint" style={{ fontSize: 'var(--fs-sm)' }}>
          No consumers attached.
        </span>
      )}
      <table className="args">
        <tbody>
          {list.map((c) => (
            <tr key={c.consumer_tag}>
              <td title={c.consumer_tag}>
                {c.channel_details?.connection_name ??
                  c.channel_details?.peer_host ??
                  c.consumer_tag}
              </td>
              <td>
                prefetch {c.prefetch_count} · {c.ack_required ? 'manual ack' : 'auto ack'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function EdgeDetails({
  connId,
  edge,
  byId,
  onSelectNode,
}: {
  connId: string;
  edge: TopologyEdge;
  byId: Map<string, TopologyNode>;
  onSelectNode: (id: string) => void;
}) {
  const s = byId.get(edge.source)!;
  const t = byId.get(edge.target)!;
  const explain =
    edge.kind === 'dead-letter'
      ? `Messages rejected, expired or dropped by a length limit in "${s.name}" are republished to this exchange${edge.routingKey !== undefined ? ` with routing key "${edge.routingKey}"` : ' with their original routing key'}.`
      : edge.kind === 'alternate'
        ? `Messages that no binding of "${displayName(s)}" matches are forwarded here instead of being dropped.`
        : edge.implicit
          ? 'Every queue is bound to the default exchange with its own name as routing key.'
          : edge.kind === 'shovel'
            ? `Shovel "${edge.shovel?.name}" consumes from "${displayName(s)}" and republishes to "${displayName(t)}".`
            : undefined;
  return (
    <>
      {edge.shovel && (
        <section className="topo__section">
          <div className="label">
            <span>Shovel</span>
            <span>
              <Led
                tone={
                  edge.shovel.state === 'running'
                    ? 'ok'
                    : edge.shovel.state === 'terminated'
                      ? 'err'
                      : 'warn'
                }
              />{' '}
              {edge.shovel.state}
            </span>
          </div>
          <Link
            className="btn btn--sm"
            href={`/c/${encodeURIComponent(connId)}/shovels?shovel=${encodeURIComponent(`${edge.shovel.vhost}/${edge.shovel.name}`)}`}
          >
            Open in shovel manager →
          </Link>
        </section>
      )}
      {explain && (
        <section className="topo__section">
          <p style={{ fontSize: 'var(--fs-sm)' }} className="muted">
            {explain}
          </p>
        </section>
      )}
      <section className="topo__section">
        <table className="args">
          <tbody>
            <tr>
              <td>source</td>
              <td>
                <button className="btn btn--ghost btn--sm" onClick={() => onSelectNode(s.id)}>
                  {displayName(s)}
                </button>
              </td>
            </tr>
            <tr>
              <td>destination</td>
              <td>
                <button className="btn btn--ghost btn--sm" onClick={() => onSelectNode(t.id)}>
                  {displayName(t)}
                </button>
              </td>
            </tr>
            {edge.routingKey !== undefined && (
              <tr>
                <td>routing key</td>
                <td>{edge.routingKey === '' ? '(empty)' : edge.routingKey}</td>
              </tr>
            )}
            {edge.origin && (
              <tr>
                <td>configured by</td>
                <td>
                  {edge.origin === 'argument'
                    ? 'argument'
                    : edge.origin === 'policy'
                      ? `policy ${s.policy ?? ''}`
                      : `operator policy ${s.operatorPolicy ?? ''}`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {edge.arguments && <ArgsSection title="Binding arguments" args={edge.arguments} />}
    </>
  );
}
