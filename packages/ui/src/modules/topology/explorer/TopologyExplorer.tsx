import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { Search } from 'lucide-react';
import { displayName, type Topology } from '@rabbit-ui/core/topology/model';
import { sectionHref } from '@platform/shell/navigation';
import { useSettings } from '@platform/shell/settings';
import type { RailState } from '@platform/shell/Shell';
import { useCurrent } from '@platform/shell/useCurrent';
import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { useSetExplorerActive, useTopologyFeed } from '../live/TopologyFeed';
import { FOCUS_PARAM } from '../useFocusParam';
import type { ExplorerAction } from './explorer-keys';
import { explorerRows, sectionOf, type ExplorerSection } from './explorer-rows';
import { ExplorerList } from './ExplorerList';
import { ExplorerRail } from './ExplorerRail';
import './explorer.css';

type OpenSections = Record<ExplorerSection, boolean>;

/** Closed until asked for: an open section keeps the topology stream running on every page. */
const CLOSED: OpenSections = { queues: false, exchanges: false };

/**
 * Queues and exchanges of the current vhost in the navigation rail, each expanding into its
 * neighbourhood (docs/topology.md#explorer).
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
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [activeKey, setActiveKey] = useState<string>();

  const rows = useMemo(
    () => explorerRows(topology ?? EMPTY, { open, expanded, filter }),
    [topology, open, expanded, filter],
  );

  const run = (action: ExplorerAction) => {
    switch (action.type) {
      case 'move':
        setActiveKey(action.key);
        return;
      case 'toggle-section':
        setOpen({ ...open, [action.section]: !open[action.section] });
        return;
      case 'expand':
      case 'collapse': {
        const next = new Set(expanded);
        if (action.type === 'expand') {
          next.add(action.nodeId);
        } else {
          next.delete(action.nodeId);
        }
        setExpanded(next);
        setActiveKey(action.nodeId);
        return;
      }
      case 'open-neighbour': {
        const node = topology?.nodes.find((n) => n.id === action.nodeId);
        const section = node && sectionOf(node);
        if (!node || !section) {
          return;
        }
        setOpen({ ...open, [section]: true });
        setExpanded(new Set([...expanded, node.id]));
        if (!displayName(node).toLowerCase().includes(filter.trim().toLowerCase())) {
          setFilter('');
        }
        setActiveKey(node.id);
        return;
      }
      case 'show-on-graph': {
        const params = new URLSearchParams({ vhost, [FOCUS_PARAM]: action.nodeId });
        navigate(`${sectionHref(connId, 'topology')}?${params.toString()}`);
        return;
      }
    }
  };

  const listing = open.queues || open.exchanges;
  return (
    <>
      {listing && (
        <div className="input-with-icon explorer__filter">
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
