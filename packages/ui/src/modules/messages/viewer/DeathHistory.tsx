import { deathReasonLabel, deathRecords } from '@rabbit-ui/core/messages/dead-letter';
import { fmtDateTime } from '@platform/format/format';

/** `x-death` explained: where the message died, why and how often – newest first. */
export function DeathHistory({ headers }: { headers: Record<string, unknown> | undefined }) {
  const records = deathRecords(headers);
  if (records.length === 0) {
    return null;
  }
  return (
    <section className="death-history">
      <h4>Dead-letter history</h4>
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
          {records.map((d) => (
            <tr key={`${d.queue}\0${d.reason}`}>
              <td className="mono">{d.queue}</td>
              <td>{deathReasonLabel(d.reason)}</td>
              <td className="num">{d.count}</td>
              <td className="mono">
                {d.exchange || '(default exchange)'}
                {d.routingKeys.length > 0 && ` / ${d.routingKeys.join(', ')}`}
              </td>
              <td className="nowrap">{d.time !== undefined ? fmtDateTime(d.time * 1000) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
