import type { Exchange, Queue } from '@rabbit-ui/core/management/resources.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { connectionPath, query, request } from './http';

export interface ConsumerDetail {
  consumer_tag: string;
  prefetch_count: number;
  ack_required: boolean;
  channel_details?: { connection_name?: string; peer_host?: string };
}

export type QueueDetail = Queue & { consumer_details?: ConsumerDetail[] };

/** Read-only broker objects used by several modules (pickers, previews). */
export const brokerApi = {
  queues: (connId: string, vhost: string) =>
    request<Queue[]>('GET', `${connectionPath(connId)}/queues${query({ vhost })}`),
  exchanges: (connId: string, vhost: string) =>
    request<Exchange[]>('GET', `${connectionPath(connId)}/exchanges${query({ vhost })}`),
  queue: (connId: string, vhost: string, name: string) =>
    request<QueueDetail>('GET', `${connectionPath(connId)}/queue${query({ vhost, name })}`),
  topology: (connId: string, vhost: string) =>
    request<Topology>('GET', `${connectionPath(connId)}/topology${query({ vhost })}`),
};
