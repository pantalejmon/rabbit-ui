import type { Vhost } from '@rabbit-ui/core/management/resources';
import { fmtInt } from '@platform/format/format';
import { Badge } from '@platform/ui/Badge';

export function VhostsTable({ vhosts }: { vhosts: Vhost[] | undefined }) {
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
          {(vhosts ?? []).map((vhost) => (
            <tr key={vhost.name}>
              <td>
                <span className="cell-primary">
                  <span className="mono">{vhost.name}</span>
                  {vhost.tags?.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </span>
              </td>
              <td className="text-2">{vhost.default_queue_type ?? 'classic'}</td>
              <td className="r num">{fmtInt(vhost.messages_ready)}</td>
              <td className="r num">{fmtInt(vhost.messages_unacknowledged)}</td>
              <td className="r num">{fmtInt(vhost.messages)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
