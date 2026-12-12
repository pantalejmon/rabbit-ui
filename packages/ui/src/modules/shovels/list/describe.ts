import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { effectiveVhost, isLocalUri } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import { shovelFormFromValue } from '@rabbit-ui/core/shovels/form.logic';
import type { ShovelEndpointForm } from '@rabbit-ui/core/shovels/form.dto';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { connectionForUri, safeParse } from '../endpoint-uri';

export interface EndpointSummary {
  broker: string;
  vhost: string;
  object: string;
  name: string;
}

const OBJECT_LABEL: Record<ShovelEndpointForm['target'], string> = {
  queue: 'Queue',
  exchange: 'Exchange',
  address: 'Address',
  original: 'Original exchange',
};

/** The broker a URI points at, in words: a saved connection's name, `This broker` or host:port. */
export function brokerOf(
  uri: string | undefined,
  connections: readonly ConnectionSummary[],
): { broker: string; vhost: string } {
  const parts = safeParse(uri ?? '');
  if (!parts) {
    return { broker: uri ?? 'Unknown', vhost: 'unknown' };
  }
  if (isLocalUri(parts)) {
    return { broker: 'This broker', vhost: effectiveVhost(parts) };
  }
  const hostPort = `${parts.host}${parts.port ? `:${parts.port}` : ''}`;
  const connection = connectionForUri(uri ?? '', connections);
  return {
    broker: connection ? `${connection.name} (${hostPort})` : hostPort,
    vhost: effectiveVhost(parts),
  };
}

/** Source and destination in words, from the definition or – without read access to it – the status. */
export function summarize(
  row: ShovelRow,
  connections: readonly ConnectionSummary[],
): { src: EndpointSummary; dest: EndpointSummary } | undefined {
  if (row.definition) {
    const form = shovelFormFromValue(row.name, row.vhost, row.definition);
    const describe = (endpointForm: ShovelEndpointForm): EndpointSummary => ({
      ...brokerOf(endpointForm.uris[0], connections),
      object: OBJECT_LABEL[endpointForm.target],
      name:
        endpointForm.target === 'exchange' && endpointForm.routingKey
          ? `${endpointForm.name} (key ${endpointForm.routingKey})`
          : endpointForm.name,
    });
    return { src: describe(form.src), dest: describe(form.dest) };
  }
  const status = row.status;
  if (!status) {
    return undefined;
  }
  const describe = (side: 'src' | 'dest'): EndpointSummary => {
    const queue = status[`${side}_queue`];
    const exchange = status[`${side}_exchange`];
    const address = status[`${side}_address`];
    const object =
      queue !== undefined
        ? 'Queue'
        : exchange !== undefined
          ? 'Exchange'
          : address !== undefined
            ? 'Address'
            : 'Original exchange';
    return {
      ...brokerOf(status[`${side}_uri`], connections),
      object,
      name: queue ?? exchange ?? address ?? '',
    };
  };
  return { src: describe('src'), dest: describe('dest') };
}
