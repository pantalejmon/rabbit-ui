import {
  effectiveVhost,
  isLocalUri,
  parseAmqpUri,
  shovelFormFromValue,
  type ConnectionSummary,
  type ShovelRow,
} from '@rabbit-ui/core';

export interface EndpointSummary {
  broker: string;
  vhost: string;
  object: string;
  name: string;
}

function brokerOf(
  uri: string | undefined,
  connections: readonly ConnectionSummary[],
): { broker: string; vhost: string } {
  try {
    const p = parseAmqpUri(uri ?? '');
    if (isLocalUri(p)) return { broker: 'this broker', vhost: effectiveVhost(p) };
    const hostport = `${p.host}${p.port ? `:${p.port}` : ''}`;
    const conn = connectionForUri(uri ?? '', connections);
    return { broker: conn ? `${conn.name} (${hostport})` : hostport, vhost: effectiveVhost(p) };
  } catch {
    return { broker: uri ?? '?', vhost: '?' };
  }
}

/** Saved connection whose AMQP URL points at the same host and port. */
export function connectionForUri(
  uri: string,
  connections: readonly ConnectionSummary[],
): ConnectionSummary | undefined {
  try {
    const p = parseAmqpUri(uri);
    if (isLocalUri(p)) return undefined;
    const port = p.port ?? (p.scheme === 'amqps' ? 5671 : 5672);
    return connections.find((c) => {
      if (!c.amqpUrl) return false;
      try {
        const q = parseAmqpUri(c.amqpUrl);
        return (
          q.host.toLowerCase() === p.host.toLowerCase() &&
          (q.port ?? (q.scheme === 'amqps' ? 5671 : 5672)) === port
        );
      } catch {
        return false;
      }
    });
  } catch {
    return undefined;
  }
}

export function summarize(
  row: ShovelRow,
  connections: readonly ConnectionSummary[],
): { src: EndpointSummary; dest: EndpointSummary } | undefined {
  if (row.definition) {
    const f = shovelFormFromValue(row.name, row.vhost, row.definition);
    const ep = (e: typeof f.src | typeof f.dest): EndpointSummary => ({
      ...brokerOf(e.uris[0], connections),
      object: e.target === 'original' ? 'original exchange' : e.target,
      name: e.target === 'exchange' && e.routingKey ? `${e.name} [${e.routingKey}]` : e.name,
    });
    return { src: ep(f.src), dest: ep(f.dest) };
  }
  const s = row.status;
  if (!s) return undefined;
  const ep = (side: 'src' | 'dest'): EndpointSummary => {
    const q = s[`${side}_queue`];
    const x = s[`${side}_exchange`];
    const a = s[`${side}_address`];
    return {
      ...brokerOf(s[`${side}_uri`], connections),
      object:
        q !== undefined
          ? 'queue'
          : x !== undefined
            ? 'exchange'
            : a !== undefined
              ? 'address'
              : 'original exchange',
      name: q ?? x ?? a ?? '',
    };
  };
  return { src: ep('src'), dest: ep('dest') };
}
