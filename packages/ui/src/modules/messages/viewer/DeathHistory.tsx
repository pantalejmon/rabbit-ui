import { Link } from 'wouter';
import { Undo2 } from 'lucide-react';
import { deathReasonLabel, deathRecords } from '@rabbit-ui/core/messages/dead-letter.logic';
import { fmtDateTime } from '@platform/format/format.util';
import type { JSX } from 'react';

/** `x-death` explained: where the message died, why and how often – newest first. */
export function DeathHistory({
  headers,
  moveBackHref,
}: {
  headers: Record<string, unknown> | undefined;
  /** Offered for the queue the message died in last – the move takes all ready messages. */
  moveBackHref?: ((toQueue: string) => string) | undefined;
}): JSX.Element | null {
  const records = deathRecords(headers);
  if (records.length === 0) {
    return null;
  }
  return (
    <section className="death-history">
      <div className="death-history__head">
        <h4>Dead-letter history</h4>
        {moveBackHref && records[0] && (
          <Link className="btn btn--sm" href={moveBackHref(records[0].queue)}>
            <Undo2 /> Move messages back to <span className="mono">{records[0].queue}</span>
          </Link>
        )}
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Queue</th>
            <th>Reason</th>
            <th className="num">Times</th>
            <th>Originally published to</th>
            <th>Last</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={`${record.queue}\0${record.reason}`}>
              <td className="mono">{record.queue}</td>
              <td>{deathReasonLabel(record.reason)}</td>
              <td className="num">{record.count}</td>
              <td className="mono">
                {record.exchange || '(default exchange)'}
                {record.routingKeys.length > 0 && ` / ${record.routingKeys.join(', ')}`}
              </td>
              <td className="nowrap">
                {record.time !== undefined ? fmtDateTime(record.time * 1000) : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
