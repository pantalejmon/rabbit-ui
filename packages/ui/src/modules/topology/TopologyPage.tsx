import { ReactFlowProvider } from '@xyflow/react';
import { useRequiredVhost } from '@platform/shell/useRequiredVhost';
import { useTopologyFeed } from './live/TopologyFeed';
import { TopologyView } from './TopologyView';
import './topology.css';

export function TopologyPage({ connId }: { connId: string }) {
  // the graph is per vhost
  const vhost = useRequiredVhost(connId);
  const stream = useTopologyFeed();

  return (
    <ReactFlowProvider>
      <TopologyView key={`${connId}\0${vhost}`} connId={connId} vhost={vhost} stream={stream} />
    </ReactFlowProvider>
  );
}
