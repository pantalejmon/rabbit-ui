import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { ClientLayer } from '@rabbit-ui/core/topology/clients.dto';
import type { RecreateJob } from '@rabbit-ui/core/topology/recreate.dto';
import { connectionPath, query, request } from '@platform/api/http.util';

export interface ExchangeDraft {
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}

export interface QueueDraft {
  type: string;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}

export interface BindingRef {
  vhost: string;
  source: string;
  destinationType: 'queue' | 'exchange';
  destination: string;
}

const object = (connId: string, kind: 'exchanges' | 'queues', vhost: string, name: string) =>
  `${connectionPath(connId)}/${kind}/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`;

/** Topology writes (the server validates again and enforces read-only) and the clients layer. */
export const topologyApi = {
  clients: (connId: string, vhost: string) =>
    request<ClientLayer>('GET', `${connectionPath(connId)}/topology/clients${query({ vhost })}`),
  createExchange: (connId: string, vhost: string, name: string, draft: ExchangeDraft) =>
    request<{ ok: true }>('PUT', object(connId, 'exchanges', vhost, name), draft),
  deleteExchange: (connId: string, vhost: string, name: string, ifUnused: boolean) =>
    request<void>(
      'DELETE',
      `${object(connId, 'exchanges', vhost, name)}${query({ ifUnused: ifUnused ? '1' : undefined })}`,
    ),
  createQueue: (connId: string, vhost: string, name: string, draft: QueueDraft) =>
    request<{ ok: true }>('PUT', object(connId, 'queues', vhost, name), draft),
  deleteQueue: (connId: string, vhost: string, name: string, ifEmpty: boolean) =>
    request<void>(
      'DELETE',
      `${object(connId, 'queues', vhost, name)}${query({ ifEmpty: ifEmpty ? '1' : undefined })}`,
    ),
  purgeQueue: (connId: string, vhost: string, name: string) =>
    request<void>('DELETE', `${object(connId, 'queues', vhost, name)}/contents`),
  createBinding: (connId: string, ref: BindingRef, routingKey: string, args: Arguments) =>
    request<{ ok: true }>('POST', `${connectionPath(connId)}/bindings`, {
      ...ref,
      routingKey,
      arguments: args,
    }),
  /** Changes key or arguments: the broker gets the new binding, then loses the old one. */
  replaceBinding: (
    connId: string,
    ref: BindingRef,
    propertiesKey: string,
    routingKey: string,
    args: Arguments,
  ) =>
    request<void>('PUT', `${connectionPath(connId)}/bindings`, {
      ...ref,
      propertiesKey,
      routingKey,
      arguments: args,
    }),
  /** Starts an edit that declares the queue again (docs/editing.md); follow it with `editJob`. */
  editQueue: (
    connId: string,
    vhost: string,
    name: string,
    edit: { name: string; draft: QueueDraft },
  ) => request<RecreateJob>('POST', `${object(connId, 'queues', vhost, name)}/edit`, edit),
  editExchange: (
    connId: string,
    vhost: string,
    name: string,
    edit: { name: string; draft: ExchangeDraft },
  ) => request<RecreateJob>('POST', `${object(connId, 'exchanges', vhost, name)}/edit`, edit),
  editJob: (connId: string, id: string) =>
    request<RecreateJob>('GET', `${connectionPath(connId)}/edits/${encodeURIComponent(id)}`),
  deleteBinding: (connId: string, ref: BindingRef, propertiesKey: string) =>
    request<void>(
      'DELETE',
      `${connectionPath(connId)}/bindings${query({ ...ref, propertiesKey })}`,
    ),
};
