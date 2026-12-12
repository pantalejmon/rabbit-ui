import type { Overview } from '@rabbit-ui/core/management/resources.dto';
import { fmtCompact, fmtInt, fmtRate } from '@platform/format/format.util';
import { Skeleton } from '@platform/ui/Skeleton';
import { Stat } from '@platform/ui/Stat';
import type { JSX } from 'react';

/** Key figures of the whole broker. */
export function TotalsRow({
  overview,
  ratesAvailable,
}: {
  overview: Overview | undefined;
  ratesAvailable: boolean;
}): JSX.Element {
  const totals = overview?.object_totals;
  const queues = overview?.queue_totals;
  const rates = overview?.message_stats;
  const count = (label: string, value: number | undefined, sub?: string) => {
    const compacted = fmtCompact(value);
    return (
      <Stat
        label={label}
        value={overview ? compacted.value : <Skeleton />}
        unit={compacted.unit}
        sub={sub}
      />
    );
  };
  const rate = (rate: number | undefined) => (overview ? stripUnit(fmtRate(rate)) : <Skeleton />);
  const unroutableRate =
    (rates?.drop_unroutable_details?.rate ?? 0) + (rates?.return_unroutable_details?.rate ?? 0);

  return (
    <section className="stats overview-totals" aria-label="Broker totals">
      {count('Queues', totals?.queues)}
      {count('Exchanges', totals?.exchanges)}
      {count(
        'Connections',
        totals?.connections,
        `${fmtInt(totals?.channels)} ${totals?.channels === 1 ? 'channel' : 'channels'}`,
      )}
      {count('Consumers', totals?.consumers)}
      {count(
        'Messages',
        queues?.messages,
        `${fmtInt(queues?.messages_ready)} ready, ${fmtInt(queues?.messages_unacknowledged)} unacked`,
      )}
      {ratesAvailable ? (
        <Stat
          label="Publish rate"
          value={rate(rates?.publish_details?.rate)}
          unit="/s"
          sub={`Confirmed ${fmtRate(rates?.confirm_details?.rate)}`}
        />
      ) : (
        <Stat label="Publish rate" value="—" sub="Message rates are disabled on this broker" />
      )}
      <Stat
        label="Unroutable"
        value={rate(unroutableRate)}
        unit="/s"
        sub={`${fmtInt((rates?.drop_unroutable ?? 0) + (rates?.return_unroutable ?? 0))} since start`}
      />
    </section>
  );
}

function stripUnit(formatted: string): string {
  return formatted.replace('/s', '');
}
