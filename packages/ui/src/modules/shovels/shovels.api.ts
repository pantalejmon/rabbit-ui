import type {
  ShovelCheckRequest,
  ShovelCheckResult,
  ShovelListResponse,
} from '@rabbit-ui/core/shovels/contract.dto';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form.dto';
import { connectionPath, request } from '@platform/api/http.util';

const shovel = (connId: string, vhost: string, name: string) =>
  `${connectionPath(connId)}/shovels/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`;

export const shovelsApi = {
  list: (connId: string) => request<ShovelListResponse>('GET', `${connectionPath(connId)}/shovels`),
  save: (connId: string, vhost: string, name: string, value: ShovelValue) =>
    request<{ ok: true; created: boolean }>('PUT', shovel(connId, vhost, name), { value }),
  remove: (connId: string, vhost: string, name: string) =>
    request<void>('DELETE', shovel(connId, vhost, name)),
  restart: (connId: string, vhost: string, name: string) =>
    request<void>('POST', `${shovel(connId, vhost, name)}/restart`),
  check: (connId: string, req: ShovelCheckRequest) =>
    request<ShovelCheckResult>('POST', `${connectionPath(connId)}/shovels/check`, req),
};
