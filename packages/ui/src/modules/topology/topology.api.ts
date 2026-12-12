import { connectionPath, query, request } from '@platform/api/http.util';
import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { ClientLayer } from '@rabbit-ui/core/topology/clients.dto';
import type { RecreateJob } from '@rabbit-ui/core/topology/recreate.dto';
import type { BindingRef, ExchangeDraft, QueueDraft } from './topology-api.dto';

const object = (connId: string, kind: 'exchanges' | 'queues', vhost: string, name: string) =>
  `${connectionPath(connId)}/${kind}/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`;

/** Topology writes (the server validates again and enforces read-only) and the clients layer. */
export const topologyApi = {
  clients: (connId: string, vhost: string): Promise<ClientLayer> =>
    request<ClientLayer>('GET', `${connectionPath(connId)}/topology/clients${query({ vhost })}`),
  createExchange: (
    connId: string,
    vhost: string,
    name: string,
    draft: ExchangeDraft,
  ): Promise<{ ok: true }> =>
    request<{ ok: true }>('PUT', object(connId, 'exchanges', vhost, name), draft),
  deleteExchange: (connId: string, vhost: string, name: string, ifUnused: boolean): Promise<void> =>
    request<void>(
      'DELETE',
      `${object(connId, 'exchanges', vhost, name)}${query({ ifUnused: ifUnused ? '1' : undefined })}`,
    ),
  createQueue: (
    connId: string,
    vhost: string,
    name: string,
    draft: QueueDraft,
  ): Promise<{ ok: true }> =>
    request<{ ok: true }>('PUT', object(connId, 'queues', vhost, name), draft),
  deleteQueue: (connId: string, vhost: string, name: string, ifEmpty: boolean): Promise<void> =>
    request<void>(
      'DELETE',
      `${object(connId, 'queues', vhost, name)}${query({ ifEmpty: ifEmpty ? '1' : undefined })}`,
    ),
  purgeQueue: (connId: string, vhost: string, name: string): Promise<void> =>
    request<void>('DELETE', `${object(connId, 'queues', vhost, name)}/contents`),
  createBinding: (
    connId: string,
    ref: BindingRef,
    routingKey: string,
    args: Arguments,
  ): Promise<{ ok: true }> =>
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
  ): Promise<void> =>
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
  ): Promise<RecreateJob> =>
    request<RecreateJob>('POST', `${object(connId, 'queues', vhost, name)}/edit`, edit),
  editExchange: (
    connId: string,
    vhost: string,
    name: string,
    edit: { name: string; draft: ExchangeDraft },
  ): Promise<RecreateJob> =>
    request<RecreateJob>('POST', `${object(connId, 'exchanges', vhost, name)}/edit`, edit),
  editJob: (connId: string, id: string): Promise<RecreateJob> =>
    request<RecreateJob>('GET', `${connectionPath(connId)}/edits/${encodeURIComponent(id)}`),
  deleteBinding: (connId: string, ref: BindingRef, propertiesKey: string): Promise<void> =>
    request<void>(
      'DELETE',
      `${connectionPath(connId)}/bindings${query({ ...ref, propertiesKey })}`,
    ),
};
