import { useEffect } from 'react';
import { useSearchParams } from 'wouter';
import type { Topology } from '@rabbit-ui/core/topology/model';

/** `?focus=<node id>` on the topology page – how "Show on graph" in the sidebar explorer links here. */
export const FOCUS_PARAM = 'focus';
/** The node and what is directly connected to it – the same neighbourhood the explorer lists. */
export const FOCUS_NEIGHBOURS_DEPTH = 1;

/**
 * Hands a `?focus=` node to `onFocus` once the topology has arrived, then drops the parameter so
 * that clearing the focus is not undone by the URL.
 */
export function useFocusParam(
  topology: Topology | undefined,
  onFocus: (nodeId: string) => void,
): void {
  const [params, setParams] = useSearchParams();
  const nodeId = params.get(FOCUS_PARAM);

  useEffect(() => {
    if (nodeId === null || !topology) {
      return;
    }
    if (topology.nodes.some((n) => n.id === nodeId)) {
      onFocus(nodeId);
    }
    setParams(
      (current) => {
        current.delete(FOCUS_PARAM);
        return current;
      },
      { replace: true },
    );
  }, [nodeId, topology, onFocus, setParams]);
}
