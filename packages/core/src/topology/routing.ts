import type { Topology, TopologyEdge, TopologyNode } from './model.js';
import { displayName } from './model.js';

/** AMQP 0-9-1 topic matching: `*` = exactly one word, `#` = zero or more words. */
export function topicMatches(pattern: string, routingKey: string): boolean {
  const p = pattern.split('.');
  const k = routingKey === '' ? [] : routingKey.split('.');
  // Memoised recursion over (pattern index, key index).
  const memo = new Map<number, boolean>();
  const match = (i: number, j: number): boolean => {
    const key = i * (k.length + 1) + j;
    const cached = memo.get(key);
    if (cached !== undefined) {
      return cached;
    }
    let r: boolean;
    if (i === p.length) {
      r = j === k.length;
    } else if (p[i] === '#') {
      r = match(i + 1, j) || (j < k.length && match(i, j + 1));
    } else {
      r = j < k.length && (p[i] === '*' || p[i] === k[j]) && match(i + 1, j + 1);
    }
    memo.set(key, r);
    return r;
  };
  // An empty pattern matches only the empty key; "" splits into [""] – normalise.
  if (pattern === '') {
    return routingKey === '';
  }
  return match(0, 0);
}

export type HeaderValue = string | number | boolean | null;

/** Headers exchange matching, including the `-with-x` variants (RabbitMQ 3.10+). */
export function headersMatch(
  bindingArgs: Record<string, unknown>,
  headers: Record<string, HeaderValue>,
): boolean {
  const mode = String(bindingArgs['x-match'] ?? 'all');
  const withX = mode.endsWith('-with-x');
  const entries = Object.entries(bindingArgs).filter(
    ([k]) => k !== 'x-match' && (withX || !k.startsWith('x-')),
  );
  if (entries.length === 0) {
    return mode.startsWith('all');
  }
  const test = ([k, v]: [string, unknown]) => {
    if (!(k in headers)) {
      return false;
    }
    // A binding value of `void` (undefined/null) matches on key presence only.
    if (v === null || v === undefined) {
      return true;
    }
    return String(headers[k]) === String(v);
  };
  return mode.startsWith('any') ? entries.some(test) : entries.every(test);
}

export interface RouteRequest {
  /** Node id of the exchange the message is published to. */
  exchangeId: string;
  routingKey: string;
  headers?: Record<string, HeaderValue>;
  /** `CC` / `BCC` sender-selected distribution keys. */
  cc?: string[];
  bcc?: string[];
}

export interface RouteStep {
  nodeId: string;
  message: string;
  tone: 'info' | 'ok' | 'warn' | 'err';
  /** The bindings an exchange matched: what each was bound with and where it leads. */
  matches?: Array<{ binding: string; destination: string }>;
}

/** How a matched binding reads in the trace: its key, or why the key does not matter. */
function bindingText(type: string, e: TopologyEdge): string {
  if (type === 'fanout') {
    return 'fanout, any key';
  }
  if (type === 'headers') {
    return 'header match';
  }
  return `"${e.routingKey ?? ''}"`;
}

export interface RouteResult {
  /** Queue node ids that receive a copy. */
  queues: string[];
  /** Edges the message travels along. */
  edgeIds: string[];
  /** Exchanges visited. */
  exchanges: string[];
  steps: RouteStep[];
  unroutable: boolean;
  /** Exchanges whose type cannot be simulated – the result is incomplete. */
  uncertain: string[];
}

const SIMULATABLE = new Set(['direct', 'fanout', 'topic', 'headers']);

/**
 * Simulates where RabbitMQ would route a message. Follows exchange-to-exchange
 * bindings and alternate exchanges (used when an exchange matched no binding).
 */
export function simulateRoute(
  t: Pick<Topology, 'nodes' | 'edges'>,
  req: RouteRequest,
): RouteResult {
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const out = new Map<string, TopologyEdge[]>();
  for (const e of t.edges) {
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
  }

  const queues = new Set<string>();
  const edgeIds = new Set<string>();
  const visited = new Set<string>();
  const steps: RouteStep[] = [];
  const uncertain: string[] = [];
  const keys = [req.routingKey, ...(req.cc ?? []), ...(req.bcc ?? [])];
  const headers = req.headers ?? {};

  const start = byId.get(req.exchangeId);
  if (!start || start.kind !== 'exchange') {
    return {
      queues: [],
      edgeIds: [],
      exchanges: [],
      steps: [{ nodeId: req.exchangeId, message: 'Exchange not found', tone: 'err' }],
      unroutable: true,
      uncertain,
    };
  }
  if (start.internal) {
    steps.push({
      nodeId: start.id,
      message: `"${displayName(start)}" is internal – clients cannot publish to it directly`,
      tone: 'warn',
    });
  }

  const effectiveType = (x: TopologyNode): string =>
    x.type === 'x-delayed-message' ? String(x.arguments['x-delayed-type'] ?? 'unknown') : x.type;

  const route = (x: TopologyNode) => {
    if (visited.has(x.id)) {
      return;
    }
    visited.add(x.id);
    if (x.missing) {
      steps.push({
        nodeId: x.id,
        message: `"${x.name}" does not exist – message dropped`,
        tone: 'err',
      });
      return;
    }
    const type = effectiveType(x);
    const bindings = (out.get(x.id) ?? []).filter((e) => e.kind === 'binding');
    let matched: TopologyEdge[];

    if (x.name === '' && x.kind === 'exchange') {
      matched = bindings.filter((e) => keys.includes(e.routingKey ?? ''));
    } else if (!SIMULATABLE.has(type)) {
      uncertain.push(x.id);
      steps.push({
        nodeId: x.id,
        message: `"${displayName(x)}" is of type ${x.type} – routing cannot be simulated; it may deliver to any of its ${bindings.length} bindings`,
        tone: 'warn',
      });
      return;
    } else {
      matched = bindings.filter((e) => {
        switch (type) {
          case 'fanout':
            return true;
          case 'direct':
            return keys.includes(e.routingKey ?? '');
          case 'topic':
            return keys.some((k) => topicMatches(e.routingKey ?? '', k));
          case 'headers':
            return headersMatch(e.arguments ?? {}, headers);
          default:
            return false;
        }
      });
    }

    if (matched.length === 0) {
      const ae = (out.get(x.id) ?? []).find((e) => e.kind === 'alternate');
      if (ae) {
        steps.push({
          nodeId: x.id,
          message: `No binding of "${displayName(x)}" matched – using its alternate exchange`,
          tone: 'warn',
        });
        edgeIds.add(ae.id);
        const target = byId.get(ae.target);
        if (target) {
          route(target);
        }
      } else {
        steps.push({
          nodeId: x.id,
          message: `No binding of "${displayName(x)}" matched`,
          tone: 'info',
        });
      }
      return;
    }

    steps.push({
      nodeId: x.id,
      message: `"${displayName(x)}" (${type}) matched ${matched.length} binding${matched.length > 1 ? 's' : ''}`,
      tone: 'ok',
      matches: matched.map((e) => {
        const target = byId.get(e.target);
        return {
          binding: bindingText(type, e),
          destination: target ? `${target.kind} ${displayName(target)}` : e.target,
        };
      }),
    });
    for (const e of matched) {
      edgeIds.add(e.id);
      const target = byId.get(e.target);
      if (!target) {
        continue;
      }
      if (target.kind === 'queue') {
        queues.add(target.id);
      } else {
        route(target);
      }
    }
  };

  route(start);
  const unroutable = queues.size === 0 && uncertain.length === 0;
  if (unroutable) {
    steps.push({
      nodeId: start.id,
      message: 'Unroutable – the message is dropped (or returned if published as mandatory)',
      tone: 'err',
    });
  } else if (queues.size > 0) {
    steps.push({
      nodeId: start.id,
      message: `Delivered to ${queues.size} queue${queues.size > 1 ? 's' : ''}`,
      tone: 'ok',
    });
  }
  return {
    queues: [...queues],
    edgeIds: [...edgeIds],
    exchanges: [...visited],
    steps,
    unroutable,
    uncertain,
  };
}
