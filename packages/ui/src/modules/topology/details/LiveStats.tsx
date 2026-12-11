import type { TopologyNode } from '@rabbit-ui/core/topology/model';
import { fmtInt, fmtRate } from '@platform/format/format';
import { StatusDot } from '@platform/ui/StatusDot';
import { queueHealth } from '../canvas/node-model';
import { useNodeStats, useStatsVersion, type StatsStore } from '../live/stats-store';
import { PanelSection } from './SidePanel';
import { Sparkline } from './Sparkline';

export function QueueStats({ node, store }: { node: TopologyNode; store: StatsStore }) {
  const stats = useNodeStats(store, node.id);
  useStatsVersion(store);
  const history = store.historyOf(node.id);
  const health = queueHealth(node, stats);
  return (
    <PanelSection
      title="Live"
      meta={
        stats?.state && (
          <>
            <StatusDot tone={health === 'err' ? 'err' : 'ok'} /> {stats.state}
          </>
        )
      }
    >
      <dl className="mini-stats">
        <div>
          <dt>Total</dt>
          <dd>{fmtInt(stats?.messages)}</dd>
        </div>
        <div>
          <dt>Ready</dt>
          <dd>{fmtInt(stats?.ready)}</dd>
        </div>
        <div>
          <dt>Unacked</dt>
          <dd>{fmtInt(stats?.unacked)}</dd>
        </div>
        <div>
          <dt>Consumers</dt>
          <dd className={health === 'warn' ? 'text-warn' : undefined}>
            {fmtInt(stats?.consumers)}
          </dd>
        </div>
      </dl>
      {health === 'warn' && (
        <p className="text-warn small">Messages are waiting but no consumer is attached.</p>
      )}
      <Sparkline values={history?.messages ?? []} label="Messages over time" />
      <p className="mini-rates">
        <span>In {fmtRate(stats?.publishIn)}</span>
        <span>Delivered {fmtRate(stats?.deliver)}</span>
        <span>Acked {fmtRate(stats?.ack)}</span>
      </p>
    </PanelSection>
  );
}

export function ExchangeStats({ node, store }: { node: TopologyNode; store: StatsStore }) {
  const stats = useNodeStats(store, node.id);
  useStatsVersion(store);
  if (!stats) {
    return null;
  }
  return (
    <PanelSection
      title="Publish rate"
      meta={`In ${fmtRate(stats.publishIn)}, out ${fmtRate(stats.publishOut)}`}
    >
      <Sparkline
        values={store.historyOf(node.id)?.publishIn ?? []}
        label="Publish rate over time"
      />
    </PanelSection>
  );
}
