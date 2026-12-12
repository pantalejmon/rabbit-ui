import { useCurrent } from '@platform/shell/useCurrent';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { usePoll } from '@platform/shell/usePoll';
import { useTopologyStream } from './useTopologyStream';
import type { TopologyStream } from './topology-stream.dto';
import type { JSX } from 'react';

interface Feed {
  stream: TopologyStream;
  /** The sidebar explorer says whether it is showing anything; the feed runs only then. */
  setExplorerActive: (active: boolean) => void;
}

const FeedContext = createContext<Feed | undefined>(undefined);

/**
 * One topology stream for the current connection and vhost, shared by the graph and the sidebar
 * explorer, so both show the same data over one connection (docs/topology.md#explorer). It runs
 * while the topology page is open or the explorer shows a list.
 */
export function TopologyFeedProvider({ children }: { children: ReactNode }): JSX.Element {
  const { connId, section, vhost } = useCurrent();
  const poll = usePoll();
  const [explorerActive, setExplorerActive] = useState(false);
  const wanted = connId !== undefined && (section === 'topology' || explorerActive);
  const stream = useTopologyStream(connId ?? '', vhost, wanted && poll !== false ? poll : 0);
  const feed = useMemo(() => ({ stream, setExplorerActive }), [stream]);
  return <FeedContext.Provider value={feed}>{children}</FeedContext.Provider>;
}

function useFeed(): Feed {
  const feed = useContext(FeedContext);
  if (!feed) {
    throw new Error('useTopologyFeed needs a TopologyFeedProvider');
  }
  return feed;
}

/** The shared topology stream of the current connection and vhost. */
export function useTopologyFeed(): TopologyStream {
  return useFeed().stream;
}

export function useSetExplorerActive(): (active: boolean) => void {
  return useFeed().setExplorerActive;
}
