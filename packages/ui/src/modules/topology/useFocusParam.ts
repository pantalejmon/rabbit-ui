import { useEffect, useRef } from 'react';
import { useSearchParams } from 'wouter';
import { exchangeId, queueId } from '@rabbit-ui/core/topology/model.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { sectionHref } from '@platform/shell/navigation.logic';

/** `?focus=queue:<name>` or `exchange:<name>` – how the explorer and the palette link here. */
const FOCUS_PARAM = 'focus';
/** `&hops=2` – the focus depth, so a shared link shows the same neighbourhood. */
const HOPS_PARAM = 'hops';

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
  hops?: number,
): string {
  const params = new URLSearchParams({ vhost, [FOCUS_PARAM]: `${kind}:${name}` });
  if (hops !== undefined) {
    params.set(HOPS_PARAM, String(hops));
  }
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

/** A positive whole number of hops, or undefined for a missing or malformed value. */
function parseHops(value: string | null): number | undefined {
  const hops = value === null ? NaN : Number(value);
  return Number.isInteger(hops) && hops > 0 ? hops : undefined;
}

/** The `?focus=` value of a node: `queue:<name>` or `exchange:<name>`; other kinds have none. */
function focusValue(topology: Topology, nodeId: string): string | undefined {
  const node = topology.nodes.find((node) => node.id === nodeId);
  return node && (node.kind === 'queue' || node.kind === 'exchange')
    ? `${node.kind}:${node.name}`
    : undefined;
}

interface Snapshot {
  value: string | null;
  hops: number | undefined;
  focused: string | undefined;
  depth: number | undefined;
}

/**
 * Keeps the focus and `?focus=` / `&hops=` in step, both ways: a link, a reload or Back focuses
 * what the URL names (`hops` undefined when the link has none); focusing another object or
 * clearing writes the URL as a history entry, so an investigation can be shared, reloaded and
 * stepped back through, while a new depth for the same object replaces the entry. Whichever side
 * changed since the last run wins – that is what keeps a cleared focus from coming back.
 */
export function useFocusParam(
  topology: Topology | undefined,
  focus: { nodeId: string; depth: number } | undefined,
  onFocus: (nodeId: string, hops: number | undefined) => void,
  onClear: () => void,
): void {
  const [params, setParams] = useSearchParams();
  const value = params.get(FOCUS_PARAM);
  const hops = parseHops(params.get(HOPS_PARAM));
  const focused = topology && focus ? focusValue(topology, focus.nodeId) : undefined;
  const depth = focused === undefined ? undefined : focus?.depth;
  const last = useRef<Snapshot>({
    value: null,
    hops: undefined,
    focused: undefined,
    depth: undefined,
  });

  useEffect(() => {
    if (!topology) {
      return;
    }
    const previous = last.current;
    last.current = { value, hops, focused, depth };
    const inStep = value === (focused ?? null) && hops === depth;
    if (value !== previous.value || hops !== previous.hops) {
      if (inStep || (value === focused && hops === undefined)) {
        return;
      }
      if (value === null) {
        onClear();
        return;
      }
      const nodeId = focusNodeId(value, topology.vhost ?? '');
      if (nodeId !== undefined && topology.nodes.some((node) => node.id === nodeId)) {
        onFocus(nodeId, hops);
      }
    } else if ((focused !== previous.focused || depth !== previous.depth) && !inStep) {
      setParams(
        (current) => {
          if (focused === undefined || depth === undefined) {
            current.delete(FOCUS_PARAM);
            current.delete(HOPS_PARAM);
          } else {
            current.set(FOCUS_PARAM, focused);
            current.set(HOPS_PARAM, String(depth));
          }
          return current;
        },
        { replace: focused !== undefined && focused === value },
      );
    }
  }, [value, hops, focused, depth, topology, onFocus, onClear, setParams]);
}
