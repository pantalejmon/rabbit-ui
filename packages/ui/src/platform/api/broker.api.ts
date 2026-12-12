import type { Exchange, Queue } from '@rabbit-ui/core/management/resources.dto';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { QueueDetail } from './broker-api.dto';
import { connectionPath, query, request } from './http.util';

/** Read-only broker objects used by several modules (pickers, previews). */
export const brokerApi = {
  queues: (connId: string, vhost: string): Promise<Queue[]> =>
    request<Queue[]>('GET', `${connectionPath(connId)}/queues${query({ vhost })}`),
  exchanges: (connId: string, vhost: string): Promise<Exchange[]> =>
    request<Exchange[]>('GET', `${connectionPath(connId)}/exchanges${query({ vhost })}`),
  queue: (connId: string, vhost: string, name: string): Promise<QueueDetail> =>
    request<QueueDetail>('GET', `${connectionPath(connId)}/queue${query({ vhost, name })}`),
  topology: (connId: string, vhost: string): Promise<Topology> =>
    request<Topology>('GET', `${connectionPath(connId)}/topology${query({ vhost })}`),
};
