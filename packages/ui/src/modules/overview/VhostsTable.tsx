import { Link } from 'wouter';
import type { Vhost } from '@rabbit-ui/core/management/resources.dto';
import { fmtInt } from '@platform/format/format.util';
import { sectionHref } from '@platform/shell/navigation.logic';
import { Badge } from '@platform/ui/Badge';
import type { JSX } from 'react';

/** Each vhost opens its topology – where its messages are. */
export function VhostsTable({
  connId,
  vhosts,
}: {
  connId: string;
  vhosts: Vhost[] | undefined;
}): JSX.Element {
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
                  <Link
                    className="link-button mono"
                    href={`${sectionHref(connId, 'topology')}?${new URLSearchParams({ vhost: vhost.name })}`}
                  >
                    {vhost.name}
                  </Link>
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
