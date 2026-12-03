import { ReactFlowProvider } from '@xyflow/react';
import { usePoll } from '@platform/shell/settings';
import { useRequiredVhost } from '@platform/shell/useRequiredVhost';
import { useTopologyStream } from './live/useTopologyStream';
import { TopologyView } from './TopologyView';
import './topology.css';

export function TopologyPage({ connId }: { connId: string }) {
  // the graph is per vhost
  const vhost = useRequiredVhost(connId);

  const poll = usePoll();
  const stream = useTopologyStream(connId, vhost, poll === false ? 0 : poll);

  return (
    <ReactFlowProvider>
      <TopologyView key={`${connId}\0${vhost}`} connId={connId} vhost={vhost} stream={stream} />
    </ReactFlowProvider>
  );
}
