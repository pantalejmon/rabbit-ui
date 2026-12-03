import { useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useSearchParams } from 'wouter';
import { useVhosts } from '@platform/connections/queries';
import { usePoll } from '@platform/shell/settings';
import { useCurrent } from '@platform/shell/useCurrent';
import { useTopologyStream } from './live/useTopologyStream';
import { TopologyView } from './TopologyView';
import './topology.css';

export function TopologyPage({ connId }: { connId: string }) {
  const { vhost } = useCurrent();
  const [, setSearch] = useSearchParams();
  const vhosts = useVhosts(connId);

  // the graph is per vhost: pick one when none is selected, preferring an application vhost over "/"
  useEffect(() => {
    const preferred = vhosts.data?.find((v) => v.name !== '/') ?? vhosts.data?.[0];
    if (vhost || !preferred) {
      return;
    }
    setSearch(
      (params) => {
        params.set('vhost', preferred.name);
        return params;
      },
      { replace: true },
    );
  }, [vhost, vhosts.data, setSearch]);

  const poll = usePoll();
  const stream = useTopologyStream(connId, vhost, poll === false ? 0 : poll);

  return (
    <ReactFlowProvider>
      <TopologyView key={`${connId}\0${vhost}`} connId={connId} vhost={vhost} stream={stream} />
    </ReactFlowProvider>
  );
}
