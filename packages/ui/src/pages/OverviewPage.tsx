import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { Capabilities, Feature, Node, Overview, Vhost } from '@rabbit-ui/core';
import { usePoll } from '../app/settings';
import { useCurrent } from '../app/Shell';
import { api, problemOf } from '../lib/api';
import { fmtBytes, fmtCompact, fmtDuration, fmtInt, fmtRate, pct } from '../lib/format';
import {
  Led,
  Meter,
  Panel,
  ProblemNotice,
  Skeleton,
  Stat,
  Tag,
  type Tone,
} from '../components/primitives';

export function OverviewPage({ connId }: { connId: string }) {
  const poll = usePoll();
  const { vhost } = useCurrent();
  const caps = useQuery({
    queryKey: ['capabilities', connId],
    queryFn: () => api.capabilities(connId),
    retry: false,
  });
  const overview = useQuery({
    queryKey: ['overview', connId],
    queryFn: () => api.overview(connId),
    refetchInterval: poll,
    retry: false,
  });
  const canNodes = caps.data?.features.nodes.status === 'available';
  const nodes = useQuery({
    queryKey: ['nodes', connId],
    queryFn: () => api.nodes(connId),
    refetchInterval: poll,
    enabled: canNodes,
    retry: false,
  });
  const vhosts = useQuery({
    queryKey: ['vhosts', connId],
    queryFn: () => api.vhosts(connId),
    refetchInterval: poll,
  });

  const o = overview.data;
  const c = caps.data;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="page-header__crumbs">
            <b>{connId}</b> / {vhost ?? 'all vhosts'} / overview
          </div>
          <h1 className="page-header__title">
            {o ? o.cluster_name : <Skeleton width="12ch" />}
            {c && (
              <small>
                {c.broker.product} {c.broker.version}
              </small>
            )}
          </h1>
        </div>
        <div className="page-header__actions">
          <button
            className="btn btn--sm"
            onClick={() => {
              void caps.refetch();
              void overview.refetch();
            }}
          >
            <RefreshCw size={12} className={overview.isFetching ? 'spin' : undefined} /> Refresh
          </button>
        </div>
      </header>

      {overview.isError && (
        <ProblemNotice title="Cannot load broker overview" problem={problemOf(overview.error)} />
      )}

      <Totals overview={o} ratesAvailable={c?.features.messageRates.status === 'available'} />

      <div className="grid grid--main-side">
        <div className="grid">
          <Panel
            index="02"
            title="Nodes"
            meta={
              nodes.data &&
              `${nodes.data.filter((n) => n.running).length}/${nodes.data.length} running`
            }
            flush
          >
            {!canNodes && c ? (
              <div className="panel__body muted">{c.features.nodes.note}</div>
            ) : nodes.isError ? (
              <div className="panel__body">
                <ProblemNotice problem={problemOf(nodes.error)} />
              </div>
            ) : (
              <NodesTable nodes={nodes.data} />
            )}
          </Panel>
          <Panel
            index="03"
            title="Virtual hosts"
            meta={vhosts.data && `${vhosts.data.length} total`}
            flush
          >
            <VhostTable vhosts={vhosts.data} />
          </Panel>
        </div>
        <div className="grid">
          <Panel index="04" title="Capabilities" meta={c && <span>{c.user.name}</span>} flush>
            {caps.isError ? (
              <div className="panel__body">
                <ProblemNotice problem={problemOf(caps.error)} />
              </div>
            ) : (
              <CapabilityList caps={c} />
            )}
          </Panel>
          {c && <BrokerFacts caps={c} overview={o} />}
        </div>
      </div>
    </div>
  );
}

function Totals({
  overview: o,
  ratesAvailable,
}: {
  overview: Overview | undefined;
  ratesAvailable: boolean;
}) {
  const t = o?.object_totals;
  const q = o?.queue_totals;
  const m = o?.message_stats;
  const tile = (label: string, n: number | undefined, sub?: string) => {
    const f = fmtCompact(n);
    return <Stat label={label} value={o ? f.value : <Skeleton />} unit={f.unit} sub={sub} />;
  };
  return (
    <section aria-label="Totals">
      <div className="stats">
        {tile('Queues', t?.queues)}
        {tile('Exchanges', t?.exchanges)}
        {tile('Connections', t?.connections, `${fmtInt(t?.channels)} channels`)}
        {tile('Consumers', t?.consumers)}
        {tile(
          'Messages',
          q?.messages,
          `${fmtInt(q?.messages_ready)} ready · ${fmtInt(q?.messages_unacknowledged)} unacked`,
        )}
        <Stat
          label="Publish"
          aside={!ratesAvailable && o ? <Tag>n/a</Tag> : undefined}
          value={
            o ? (
              ratesAvailable ? (
                fmtRate(m?.publish_details?.rate).replace('/s', '')
              ) : (
                '—'
              )
            ) : (
              <Skeleton />
            )
          }
          unit={ratesAvailable ? '/s' : undefined}
          sub={
            ratesAvailable
              ? `confirm ${fmtRate(m?.confirm_details?.rate)}`
              : 'metrics collection disabled'
          }
        />
        <Stat
          label="Unroutable"
          value={
            o ? (
              fmtRate(
                (m?.drop_unroutable_details?.rate ?? 0) + (m?.return_unroutable_details?.rate ?? 0),
              ).replace('/s', '')
            ) : (
              <Skeleton />
            )
          }
          unit="/s"
          sub={`${fmtInt((m?.drop_unroutable ?? 0) + (m?.return_unroutable ?? 0))} total`}
        />
      </div>
    </section>
  );
}

function level(p: number | undefined, warn = 70, err = 90): 'ok' | 'warn' | 'err' | undefined {
  if (p === undefined) return undefined;
  return p >= err ? 'err' : p >= warn ? 'warn' : undefined;
}

function NodesTable({ nodes }: { nodes: Node[] | undefined }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Node</th>
            <th>Memory</th>
            <th>Disk free</th>
            <th>File descr.</th>
            <th className="r">Uptime</th>
          </tr>
        </thead>
        <tbody>
          {(nodes ?? []).map((n) => {
            const mem = pct(n.mem_used, n.mem_limit);
            const fd = pct(n.fd_used, n.fd_total);
            // Disk: show how far free space is above the alarm limit (limit at 25% of the scale).
            const diskScale = n.disk_free_limit ? n.disk_free_limit * 4 : undefined;
            const disk =
              diskScale && n.disk_free !== undefined
                ? Math.min(100, (n.disk_free / diskScale) * 100)
                : undefined;
            return (
              <tr key={n.name}>
                <td>
                  <span className="cell-name">
                    <Led
                      tone={!n.running ? 'err' : n.mem_alarm || n.disk_free_alarm ? 'warn' : 'ok'}
                    />
                    {n.name}
                    {n.type && <Tag>{n.type}</Tag>}
                    {(n.mem_alarm || n.disk_free_alarm) && <Tag tone="err">alarm</Tag>}
                  </span>
                </td>
                <td>
                  <Meter
                    percent={mem}
                    level={level(mem, 60, 80)}
                    label={`${fmtBytes(n.mem_used)} / ${fmtBytes(n.mem_limit)}`}
                  />
                </td>
                <td>
                  <Meter
                    percent={disk}
                    limitPercent={diskScale ? 25 : undefined}
                    level={n.disk_free_alarm ? 'err' : 'ok'}
                    label={fmtBytes(n.disk_free)}
                  />
                </td>
                <td>
                  <Meter
                    percent={fd}
                    level={level(fd)}
                    label={`${fmtInt(n.fd_used)} / ${fmtInt(n.fd_total)}`}
                  />
                </td>
                <td className="r num">{fmtDuration(n.uptime)}</td>
              </tr>
            );
          })}
          {!nodes && (
            <tr>
              <td colSpan={5}>
                <Skeleton width="40%" />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function VhostTable({ vhosts }: { vhosts: Vhost[] | undefined }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Default queue type</th>
            <th className="r">Ready</th>
            <th className="r">Unacked</th>
            <th className="r">Total</th>
          </tr>
        </thead>
        <tbody>
          {(vhosts ?? []).map((v) => (
            <tr key={v.name}>
              <td>
                <span className="cell-name">
                  {v.name}
                  {v.tags?.map((t) => (
                    <Tag key={t} plain>
                      {t}
                    </Tag>
                  ))}
                </span>
              </td>
              <td className="mono muted">{v.default_queue_type ?? 'classic'}</td>
              <td className="r num">{fmtInt(v.messages_ready)}</td>
              <td className="r num">{fmtInt(v.messages_unacknowledged)}</td>
              <td className="r num">{fmtInt(v.messages)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_TONE: Record<Feature['status'], Tone> = {
  available: 'ok',
  unavailable: 'err',
  unknown: 'warn',
};

export function CapabilityList({ caps }: { caps: Capabilities | undefined }) {
  if (!caps) {
    return (
      <div className="panel__body">
        <Skeleton width="60%" />
      </div>
    );
  }
  return (
    <div className="features">
      {Object.values(caps.features).map((f) => (
        <div className="feature" key={f.id}>
          <Led tone={STATUS_TONE[f.status]} />
          <span className="feature__name">{f.label}</span>
          <span className="feature__status">{f.status}</span>
          {f.note && <span className="feature__note">{f.note}</span>}
        </div>
      ))}
    </div>
  );
}

function BrokerFacts({ caps, overview }: { caps: Capabilities; overview: Overview | undefined }) {
  return (
    <Panel index="05" title="Broker">
      <dl className="kv">
        <dt>Node</dt>
        <dd>{caps.broker.node}</dd>
        <dt>Management</dt>
        <dd>{caps.broker.managementVersion}</dd>
        <dt>Erlang</dt>
        <dd>{caps.broker.erlangVersion ?? '—'}</dd>
        <dt>Rates mode</dt>
        <dd>{overview?.rates_mode ?? '—'}</dd>
        <dt>User</dt>
        <dd>
          {caps.user.name} <span className="faint">[{caps.user.tags.join(', ')}]</span>
        </dd>
        <dt>Exchange types</dt>
        <dd style={{ whiteSpace: 'normal' }}>{caps.exchangeTypes.join(', ')}</dd>
      </dl>
      {caps.plugins && (
        <div style={{ marginTop: 'var(--space-4)' }}>
          <div className="label" style={{ marginBottom: 'var(--space-2)' }}>
            Plugins · {caps.plugins.length}
          </div>
          <div className="chips">
            {caps.plugins.map((p) => (
              <Tag key={p} plain>
                {p.replace(/^rabbitmq_/, '')}
              </Tag>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
