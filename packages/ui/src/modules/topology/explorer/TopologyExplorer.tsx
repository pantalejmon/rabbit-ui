import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { Search } from 'lucide-react';
import type { Topology } from '@rabbit-ui/core/topology/model';
import { FocusDepthPicker } from '@platform/shell/FocusDepthPicker';
import { useSettings } from '@platform/shell/settings';
import type { RailState } from '@platform/shell/Shell';
import { useCurrent } from '@platform/shell/useCurrent';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { useSetExplorerActive, useTopologyFeed } from '../live/TopologyFeed';
import { focusHref } from '../useFocusParam';
import type { ExplorerAction } from './explorer-keys';
import { explorerRows, type ExplorerSection } from './explorer-rows';
import { ExplorerList } from './ExplorerList';
import { ExplorerRail } from './ExplorerRail';
import './explorer.css';

type OpenSections = Record<ExplorerSection, boolean>;

/** Closed until asked for: an open section keeps the topology stream running on every page. */
const CLOSED: OpenSections = { queues: false, exchanges: false };

/**
 * Queues and exchanges of the current vhost in the navigation rail; each opens on the graph,
 * focused on it (docs/topology.md#explorer).
 */
export function TopologyExplorer({ rail }: { rail: RailState }) {
  const { connId, vhost } = useCurrent();
  const { setRailCollapsed } = useSettings();
  const [open, setOpen] = useLocalStorage<OpenSections>('rabbit-ui.explorer.open', CLOSED);
  const setActive = useSetExplorerActive();
  const showing = !rail.collapsed && vhost !== undefined && (open.queues || open.exchanges);

  useEffect(() => {
    setActive(showing);
    return () => setActive(false);
  }, [showing, setActive]);

  if (rail.collapsed) {
    return rail.canExpand ? (
      <ExplorerRail
        onOpen={(section) => {
          setOpen({ ...open, [section]: true });
          setRailCollapsed(false);
        }}
      />
    ) : null;
  }
  return (
    <div className="rail__group explorer">
      <div className="rail__group-label">Explore</div>
      {connId === undefined || vhost === undefined ? (
        <p className="explorer__note">Choose a virtual host to list its queues and exchanges.</p>
      ) : (
        <ExplorerBody
          key={`${connId}\0${vhost}`}
          connId={connId}
          vhost={vhost}
          open={open}
          setOpen={setOpen}
        />
      )}
    </div>
  );
}

const EMPTY: Topology = { vhost: null, nodes: [], edges: [], warnings: [], generatedAt: '' };

function ExplorerBody({
  connId,
  vhost,
  open,
  setOpen,
}: {
  connId: string;
  vhost: string;
  open: OpenSections;
  setOpen: (open: OpenSections) => void;
}) {
  const { topology, store, problem } = useTopologyFeed();
  const [, navigate] = useLocation();
  const [filter, setFilter] = useState('');
  const [activeKey, setActiveKey] = useState<string>();

  const rows = useMemo(
    () => explorerRows(topology ?? EMPTY, { open, filter }),
    [topology, open, filter],
  );

  const run = (action: ExplorerAction) => {
    switch (action.type) {
      case 'move':
        setActiveKey(action.key);
        return;
      case 'toggle-section':
        setOpen({ ...open, [action.section]: !open[action.section] });
        return;
      case 'open': {
        const { node } = action;
        setActiveKey(node.id);
        if (node.kind === 'queue' || node.kind === 'exchange') {
          navigate(focusHref(connId, vhost, node.kind, node.name));
        }
        return;
      }
    }
  };

  const listing = open.queues || open.exchanges;
  return (
    <>
      {listing && (
        <div className="explorer__filter">
          <div className="input-with-icon">
            <Search aria-hidden />
            <input
              className="input"
              type="search"
              placeholder="Filter by name"
              aria-label="Filter queues and exchanges by name"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <FocusDepthPicker />
        </div>
      )}
      {listing && !topology && (
        <p className="explorer__note" role="status">
          {problem ? `Cannot load the topology: ${problem.message}` : 'Loading…'}
        </p>
      )}
      <ExplorerList
        rows={rows}
        store={store}
        activeKey={activeKey}
        onActivate={setActiveKey}
        onAction={run}
        label={`Queues and exchanges in ${vhost}`}
      />
    </>
  );
}
