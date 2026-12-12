import { problemOf } from '@platform/api/http.util';
import { CapabilityList } from '@platform/connections/CapabilityList';
import { PageHeader } from '@platform/ui/PageHeader';
import { Panel } from '@platform/ui/Panel';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { Skeleton } from '@platform/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { useVhosts } from '@platform/connections/useVhosts';
import { usePoll } from '@platform/shell/usePoll';
import { AttentionPanel } from './AttentionPanel';
import { BrokerPanel } from './BrokerPanel';
import { NodesTable } from './NodesTable';
import { overviewApi } from './overview.api';
import './overview.css';
import { TotalsRow } from './TotalsRow';
import { VhostsTable } from './VhostsTable';
import type { JSX } from 'react';

export function OverviewPage({ connId }: { connId: string }): JSX.Element {
  const poll = usePoll();
  const caps = useCapabilities(connId);
  const overview = useQuery({
    queryKey: ['overview', connId],
    queryFn: () => overviewApi.overview(connId),
    refetchInterval: poll,
    retry: false,
  });
  const nodesAvailable = caps.data?.features.nodes.status === 'available';
  const nodes = useQuery({
    queryKey: ['nodes', connId],
    queryFn: () => overviewApi.nodes(connId),
    refetchInterval: poll,
    enabled: nodesAvailable,
    retry: false,
  });
  const vhosts = useVhosts(connId);
  const capabilities = caps.data;
  const runningNodes = nodes.data?.filter((node) => node.running).length;

  return (
    <div className="page">
      <PageHeader
        title={overview.data ? overview.data.cluster_name : <Skeleton width="12ch" />}
        description={
          capabilities && `${capabilities.broker.product} ${capabilities.broker.version}`
        }
        actions={
          <button
            className="btn"
            onClick={() => {
              void caps.refetch();
              void overview.refetch();
            }}
          >
            <RefreshCw className={overview.isFetching ? 'spin' : undefined} /> Refresh
          </button>
        }
      />

      {overview.isError && (
        <ProblemNotice
          title="Cannot load the broker overview"
          problem={problemOf(overview.error)}
        />
      )}

      <div className="overview-layout">
        <TotalsRow
          overview={overview.data}
          ratesAvailable={capabilities?.features.messageRates.status === 'available'}
        />
        <div className="overview-grid">
          <AttentionPanel connId={connId} />
          <Panel
            className="overview-grid__wide"
            title="Nodes"
            meta={nodes.data && `${runningNodes} of ${nodes.data.length} running`}
            flush
          >
            {!nodesAvailable && capabilities ? (
              <p className="panel__empty">{capabilities.features.nodes.note}</p>
            ) : nodes.isError ? (
              <div className="panel__body">
                <ProblemNotice problem={problemOf(nodes.error)} />
              </div>
            ) : (
              <NodesTable nodes={nodes.data} />
            )}
          </Panel>
          <Panel
            className="overview-grid__wide overview-grid__vhosts"
            title="Virtual hosts"
            meta={vhosts.data && `${vhosts.data.length}`}
            flush
          >
            <VhostsTable connId={connId} vhosts={vhosts.data} />
          </Panel>
          <Panel title="Capabilities" flush>
            {caps.isError ? (
              <div className="panel__body">
                <ProblemNotice problem={problemOf(caps.error)} />
              </div>
            ) : (
              <CapabilityList caps={capabilities} />
            )}
          </Panel>
          {capabilities && <BrokerPanel caps={capabilities} overview={overview.data} />}
        </div>
      </div>
    </div>
  );
}
