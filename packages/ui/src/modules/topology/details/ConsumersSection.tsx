import { useQuery } from '@tanstack/react-query';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { brokerApi } from '@platform/api/broker.api';
import { PanelSection } from './SidePanel';

const CONSUMERS_REFRESH_MS = 10_000;

export function ConsumersSection({ connId, node }: { connId: string; node: TopologyNode }) {
  const queue = useQuery({
    queryKey: ['queue', connId, node.vhost, node.name],
    queryFn: () => brokerApi.queue(connId, node.vhost, node.name),
    refetchInterval: CONSUMERS_REFRESH_MS,
  });
  const consumers = queue.data?.consumer_details ?? [];
  return (
    <PanelSection title="Consumers" meta={queue.data ? consumers.length : undefined}>
      {queue.data && consumers.length === 0 && (
        <p className="text-2 small">No consumers attached.</p>
      )}
      {consumers.length > 0 && (
        <table className="kv-table">
          <tbody>
            {consumers.map((c) => (
              <tr key={c.consumer_tag}>
                <th scope="row" title={c.consumer_tag}>
                  {c.channel_details?.connection_name ??
                    c.channel_details?.peer_host ??
                    c.consumer_tag}
                </th>
                <td>
                  Prefetch {c.prefetch_count}, {c.ack_required ? 'manual ack' : 'auto ack'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PanelSection>
  );
}
