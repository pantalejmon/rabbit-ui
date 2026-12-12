import { AuditPage } from './modules/audit/AuditPage';
import { ConnectionsPage } from './modules/connections/ConnectionsPage';
import { ComparePage } from './modules/definitions/ComparePage';
import { DefinitionsPage } from './modules/definitions/DefinitionsPage';
import { FederationPage } from './modules/federation/FederationPage';
import { MessagesPage } from './modules/messages/MessagesPage';
import { OverviewPage } from './modules/overview/OverviewPage';
import { PoliciesPage } from './modules/policies/PoliciesPage';
import { shovelCommands } from './modules/shovels/shovel-commands.logic';
import { ShovelsPage } from './modules/shovels/ShovelsPage';
import { TopologyExplorer } from './modules/topology/explorer/TopologyExplorer';
import { TopologyFeedProvider } from './modules/topology/live/TopologyFeed';
import { topologyCommands } from './modules/topology/topology-commands.logic';
import { TopologyPage } from './modules/topology/TopologyPage';
import { ApiError } from './platform/api/api.error';
import { AuthGate } from './platform/auth/AuthGate';
import { SESSION_KEY } from './platform/auth/session.logic';
import { DEFAULT_SECTION, sectionHref } from './platform/shell/navigation.logic';
import { SettingsProvider } from './platform/shell/SettingsProvider';
import { Shell } from './platform/shell/Shell';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LucideProvider } from 'lucide-react';
import { Redirect, Route, Switch } from 'wouter';
import { useConnections } from './platform/connections/useConnections';
import type { JSX } from 'react';

const STALE_MS = 2_000;
/** Icon defaults from the style guide: 16 px in controls, stroke 1.75. */
const ICON_SIZE_PX = 16;
const ICON_STROKE = 1.75;

/** A request refused for want of a session (it expired, or someone signed out elsewhere). */
function onError(error: unknown) {
  if (error instanceof ApiError && error.problem.error === 'unauthenticated') {
    void queryClient.invalidateQueries({ queryKey: SESSION_KEY });
  }
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: STALE_MS,
      retry: (failures, error) =>
        !(error instanceof ApiError && NOT_RETRIED_STATUS.has(error.status)) && failures < 1,
    },
  },
});

/** Signed out or not allowed: asking again gives the same answer. */
const NOT_RETRIED_STATUS = new Set([401, 403]);

/** What modules add to the command palette, in the order their groups are listed. */
const COMMAND_SOURCES = [topologyCommands, shovelCommands];

const PAGES: Record<string, (props: { connId: string }) => React.ReactNode> = {
  overview: OverviewPage,
  topology: TopologyPage,
  messages: MessagesPage,
  shovels: ShovelsPage,
  federation: FederationPage,
  policies: PoliciesPage,
  definitions: DefinitionsPage,
  compare: ComparePage,
};

export function App(): JSX.Element {
  return (
    <QueryClientProvider client={queryClient}>
      <LucideProvider size={ICON_SIZE_PX} strokeWidth={ICON_STROKE}>
        <SettingsProvider>
          <AuthGate>
            <TopologyFeedProvider>
              <Shell
                railExtra={(rail) => <TopologyExplorer rail={rail} />}
                commandSources={COMMAND_SOURCES}
              >
                <Switch>
                  <Route path="/" component={Home} />
                  <Route path="/connections" component={ConnectionsPage} />
                  <Route path="/audit" component={AuditPage} />
                  <Route path="/c/:conn/:section">
                    {(params) => <SectionPage connId={params.conn} sectionId={params.section} />}
                  </Route>
                  <Route>
                    <Redirect to="/" />
                  </Route>
                </Switch>
              </Shell>
            </TopologyFeedProvider>
          </AuthGate>
        </SettingsProvider>
      </LucideProvider>
    </QueryClientProvider>
  );
}

/** Opens the first connection, or the connection list when there is none. */
function Home() {
  const connections = useConnections();
  if (!connections.data) {
    return null;
  }
  const first = connections.data[0];
  return <Redirect to={first ? sectionHref(first.id, DEFAULT_SECTION) : '/connections'} replace />;
}

function SectionPage({ connId, sectionId }: { connId: string; sectionId: string }) {
  const Page = PAGES[sectionId];
  if (!Page) {
    return <Redirect to={sectionHref(connId, DEFAULT_SECTION)} replace />;
  }
  return <Page connId={connId} />;
}
