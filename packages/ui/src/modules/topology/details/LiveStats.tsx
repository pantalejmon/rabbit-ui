import { fmtInt, fmtRate } from '@platform/format/format.util';
import { Meter } from '@platform/ui/Meter';
import { StatusDot } from '@platform/ui/StatusDot';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { queueLengthLimit } from '@rabbit-ui/core/topology/queue-limits.logic';
import { queueHealth } from '../canvas/node-model.logic';
import { type StatsStore } from '../live/stats.store';
import { useNodeStats } from '../live/useNodeStats';
import { useStatsVersion } from '../live/useStatsVersion';
import { PanelSection } from './SidePanel';
import { Sparkline } from './Sparkline';
import type { JSX } from 'react';

export function QueueStats({
  node,
  store,
}: {
  node: TopologyNode;
  store: StatsStore;
}): JSX.Element {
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
      <LengthLimit node={node} ready={stats?.ready} />
      <Sparkline values={history?.messages ?? []} label="Messages over time" format={fmtInt} />
      <p className="mini-rates">
        <span>In {fmtRate(stats?.publishIn)}</span>
        <span>Delivered {fmtRate(stats?.deliver)}</span>
        <span>Acked {fmtRate(stats?.ack)}</span>
      </p>
    </PanelSection>
  );
}

export function ExchangeStats({
  node,
  store,
}: {
  node: TopologyNode;
  store: StatsStore;
}): JSX.Element | null {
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
        format={fmtRate}
      />
    </PanelSection>
  );
}

/** Fill share at which the length meter turns amber and red. */
const LIMIT_WARN_PERCENT = 70;
const LIMIT_ERR_PERCENT = 90;

/** Ready messages against `max-length` – what overflows next (dropped, rejected or dead-lettered). */
function LengthLimit({ node, ready }: { node: TopologyNode; ready: number | undefined }) {
  const limit = queueLengthLimit(node);
  if (!limit) {
    return null;
  }
  const percent =
    ready === undefined
      ? undefined
      : limit.limit === 0
        ? 100
        : Math.min(100, (ready / limit.limit) * 100);
  const level =
    percent === undefined
      ? undefined
      : percent >= LIMIT_ERR_PERCENT
        ? 'err'
        : percent >= LIMIT_WARN_PERCENT
          ? 'warn'
          : 'ok';
  const source =
    limit.source === 'argument'
      ? 'argument x-max-length'
      : [
          node.policy && `policy ${node.policy}`,
          node.operatorPolicy && `operator policy ${node.operatorPolicy}`,
        ]
          .filter(Boolean)
          .join(', ');
  return (
    <div className="length-limit">
      <Meter
        percent={percent}
        level={level}
        label={`${fmtInt(ready)} of ${fmtInt(limit.limit)} ready`}
      />
      <p className="text-2 small">Max length from {source}</p>
    </div>
  );
}
