import { useEffect, useRef } from 'react';
import { useSearchParams } from 'wouter';
import { exchangeId, queueId, type Topology } from '@rabbit-ui/core/topology/model';
import { sectionHref } from '@platform/shell/navigation';

/** `?focus=queue:<name>` or `exchange:<name>` – how the explorer and the palette link here. */
const FOCUS_PARAM = 'focus';

/**
 * The topology page focused on a queue or exchange. Kind and name rather than the node id: the
 * id holds URL-encoded parts (`q:%2F/orders`), and wouter decodes the query string once more
 * before parsing it, which turned `%2F` into `/` and broke every link into the `/` vhost.
 */
export function focusHref(
  connId: string,
  vhost: string,
  kind: 'queue' | 'exchange',
  name: string,
): string {
  const params = new URLSearchParams({ vhost, [FOCUS_PARAM]: `${kind}:${name}` });
  return `${sectionHref(connId, 'topology')}?${params.toString()}`;
}

/** The node id a `?focus=` value names in `vhost`, if it names one. */
export function focusNodeId(value: string, vhost: string): string | undefined {
  const colon = value.indexOf(':');
  const kind = value.slice(0, colon);
  const name = value.slice(colon + 1);
  if (colon < 0) {
    return undefined;
  }
  if (kind === 'queue') {
    return queueId(vhost, name);
  }
  return kind === 'exchange' ? exchangeId(vhost, name) : undefined;
}

/** The `?focus=` value of a node: `queue:<name>` or `exchange:<name>`; other kinds have none. */
function focusValue(topology: Topology, nodeId: string): string | undefined {
  const node = topology.nodes.find((n) => n.id === nodeId);
  return node && (node.kind === 'queue' || node.kind === 'exchange')
    ? `${node.kind}:${node.name}`
    : undefined;
}

/**
 * Keeps the focused node and `?focus=` in step, both ways: a link, a reload or Back focuses
 * what the URL names; focusing or clearing on the page writes the URL (a history entry each),
 * so an investigation can be shared, reloaded and stepped back through. Whichever side changed
 * since the last run wins – that is what keeps a cleared focus from coming back from the URL.
 */
export function useFocusParam(
  topology: Topology | undefined,
  focusedNodeId: string | undefined,
  onFocus: (nodeId: string) => void,
  onClear: () => void,
): void {
  const [params, setParams] = useSearchParams();
  const value = params.get(FOCUS_PARAM);
  const focused = topology && focusedNodeId ? focusValue(topology, focusedNodeId) : undefined;
  const last = useRef<{ value: string | null; focused: string | undefined }>({
    value: null,
    focused: undefined,
  });

  useEffect(() => {
    if (!topology) {
      return;
    }
    const previous = last.current;
    last.current = { value, focused };
    if (value !== previous.value) {
      if (value === (focused ?? null)) {
        return;
      }
      if (value === null) {
        onClear();
        return;
      }
      const nodeId = focusNodeId(value, topology.vhost ?? '');
      if (nodeId !== undefined && topology.nodes.some((n) => n.id === nodeId)) {
        onFocus(nodeId);
      }
    } else if (focused !== previous.focused && (focused ?? null) !== value) {
      setParams((current) => {
        if (focused === undefined) {
          current.delete(FOCUS_PARAM);
        } else {
          current.set(FOCUS_PARAM, focused);
        }
        return current;
      });
    }
  }, [value, focused, topology, onFocus, onClear, setParams]);
}
