import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Redirect, Route, Switch } from 'wouter';
import { api } from '../lib/api';
import { ConnectionsPage } from '../pages/ConnectionsPage';
import { OverviewPage } from '../pages/OverviewPage';
import { PlannedPage } from '../pages/PlannedPage';
import { DefinitionsPage } from '../pages/DefinitionsPage';
import { PoliciesPage } from '../pages/PoliciesPage';
import { ShovelsPage } from '../pages/shovels/ShovelsPage';
import { TopologyPage } from '../pages/topology/TopologyPage';
import { SECTIONS } from './sections';
import { SettingsProvider } from './settings';
import { Shell } from './Shell';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, staleTime: 2_000, retry: 1 },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <Shell>
          <Routes />
        </Shell>
      </SettingsProvider>
    </QueryClientProvider>
  );
}

function Routes() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/connections" component={ConnectionsPage} />
      <Route path="/c/:conn/:section">
        {(params) => <SectionRoute connId={params.conn} sectionId={params.section} />}
      </Route>
      <Route>
        <Redirect to="/" />
      </Route>
    </Switch>
  );
}

function Home() {
  const connections = useQuery({ queryKey: ['connections'], queryFn: api.connections });
  if (!connections.data) return null;
  const first = connections.data[0];
  return <Redirect to={first ? `/c/${first.id}/overview` : '/connections'} replace />;
}

function SectionRoute({ connId, sectionId }: { connId: string; sectionId: string }) {
  const section = SECTIONS.find((s) => s.id === sectionId);
  if (!section) return <Redirect to={`/c/${connId}/overview`} replace />;
  if (section.planned) return <PlannedPage key={section.id} section={section} connId={connId} />;
  if (section.id === 'topology') return <TopologyPage connId={connId} />;
  if (section.id === 'shovels') return <ShovelsPage connId={connId} />;
  if (section.id === 'policies') return <PoliciesPage connId={connId} />;
  if (section.id === 'definitions') return <DefinitionsPage connId={connId} />;
  return <OverviewPage connId={connId} />;
}
