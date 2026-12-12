import type { Topology, TopologyEdge, TopologyNode } from './model.js';
import { displayName } from './model.js';

/** AMQP 0-9-1 topic matching: `*` = exactly one word, `#` = zero or more words. */
export function topicMatches(pattern: string, routingKey: string): boolean {
  const patternWords = pattern.split('.');
  const keyWords = routingKey === '' ? [] : routingKey.split('.');
  // Memoised recursion over (pattern index, key index).
  const memo = new Map<number, boolean>();
  const match = (patternIndex: number, keyIndex: number): boolean => {
    const key = patternIndex * (keyWords.length + 1) + keyIndex;
    const cached = memo.get(key);
    if (cached !== undefined) {
      return cached;
    }
    let matched: boolean;
    if (patternIndex === patternWords.length) {
      matched = keyIndex === keyWords.length;
    } else if (patternWords[patternIndex] === '#') {
      matched =
        match(patternIndex + 1, keyIndex) ||
        (keyIndex < keyWords.length && match(patternIndex, keyIndex + 1));
    } else {
      matched =
        keyIndex < keyWords.length &&
        (patternWords[patternIndex] === '*' || patternWords[patternIndex] === keyWords[keyIndex]) &&
        match(patternIndex + 1, keyIndex + 1);
    }
    memo.set(key, matched);
    return matched;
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
    ([name]) => name !== 'x-match' && (withX || !name.startsWith('x-')),
  );
  if (entries.length === 0) {
    return mode.startsWith('all');
  }
  const test = ([key, value]: [string, unknown]) => {
    if (!(key in headers)) {
      return false;
    }
    // A binding value of `void` (undefined/null) matches on key presence only.
    if (value === null || value === undefined) {
      return true;
    }
    return String(headers[key]) === String(value);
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
function bindingText(type: string, edge: TopologyEdge): string {
  if (type === 'fanout') {
    return 'fanout, any key';
  }
  if (type === 'headers') {
    return 'header match';
  }
  return `"${edge.routingKey ?? ''}"`;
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
  topology: Pick<Topology, 'nodes' | 'edges'>,
  req: RouteRequest,
): RouteResult {
  const byId = new Map(topology.nodes.map((node) => [node.id, node]));
  const out = new Map<string, TopologyEdge[]>();
  for (const edge of topology.edges) {
    (out.get(edge.source) ?? out.set(edge.source, []).get(edge.source)!).push(edge);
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

  const effectiveType = (node: TopologyNode): string =>
    node.type === 'x-delayed-message'
      ? String(node.arguments['x-delayed-type'] ?? 'unknown')
      : node.type;

  const route = (node: TopologyNode) => {
    if (visited.has(node.id)) {
      return;
    }
    visited.add(node.id);
    if (node.missing) {
      steps.push({
        nodeId: node.id,
        message: `"${node.name}" does not exist – message dropped`,
        tone: 'err',
      });
      return;
    }
    const type = effectiveType(node);
    const bindings = (out.get(node.id) ?? []).filter((edge) => edge.kind === 'binding');
    let matched: TopologyEdge[];

    if (node.name === '' && node.kind === 'exchange') {
      matched = bindings.filter((binding) => keys.includes(binding.routingKey ?? ''));
    } else if (!SIMULATABLE.has(type)) {
      uncertain.push(node.id);
      steps.push({
        nodeId: node.id,
        message: `"${displayName(node)}" is of type ${node.type} – routing cannot be simulated; it may deliver to any of its ${bindings.length} bindings`,
        tone: 'warn',
      });
      return;
    } else {
      matched = bindings.filter((binding) => {
        switch (type) {
          case 'fanout':
            return true;
          case 'direct':
            return keys.includes(binding.routingKey ?? '');
          case 'topic':
            return keys.some((key) => topicMatches(binding.routingKey ?? '', key));
          case 'headers':
            return headersMatch(binding.arguments ?? {}, headers);
          default:
            return false;
        }
      });
    }

    if (matched.length === 0) {
      const ae = (out.get(node.id) ?? []).find((edge) => edge.kind === 'alternate');
      if (ae) {
        steps.push({
          nodeId: node.id,
          message: `No binding of "${displayName(node)}" matched – using its alternate exchange`,
          tone: 'warn',
        });
        edgeIds.add(ae.id);
        const target = byId.get(ae.target);
        if (target) {
          route(target);
        }
      } else {
        steps.push({
          nodeId: node.id,
          message: `No binding of "${displayName(node)}" matched`,
          tone: 'info',
        });
      }
      return;
    }

    steps.push({
      nodeId: node.id,
      message: `"${displayName(node)}" (${type}) matched ${matched.length} binding${matched.length > 1 ? 's' : ''}`,
      tone: 'ok',
      matches: matched.map((edge) => {
        const target = byId.get(edge.target);
        return {
          binding: bindingText(type, edge),
          destination: target ? `${target.kind} ${displayName(target)}` : edge.target,
        };
      }),
    });
    for (const edge of matched) {
      edgeIds.add(edge.id);
      const target = byId.get(edge.target);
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
