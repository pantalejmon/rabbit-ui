import { useEffect } from 'react';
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

/**
 * Hands a `?focus=` node to `onFocus` once the topology has arrived, then drops the parameter so
 * that clearing the focus is not undone by the URL.
 */
export function useFocusParam(
  topology: Topology | undefined,
  onFocus: (nodeId: string) => void,
): void {
  const [params, setParams] = useSearchParams();
  const value = params.get(FOCUS_PARAM);

  useEffect(() => {
    if (value === null || !topology) {
      return;
    }
    const nodeId = focusNodeId(value, topology.vhost ?? '');
    if (nodeId !== undefined && topology.nodes.some((n) => n.id === nodeId)) {
      onFocus(nodeId);
    }
    setParams(
      (current) => {
        current.delete(FOCUS_PARAM);
        return current;
      },
      { replace: true },
    );
  }, [value, topology, onFocus, setParams]);
}
