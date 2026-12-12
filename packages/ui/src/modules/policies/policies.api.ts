import { connectionPath, query, request } from '@platform/api/http.util';
import type { PolicyDraft, PolicyList } from './policies-api.dto';

const policy = (connId: string, vhost: string, name: string, operator: boolean) =>
  `${connectionPath(connId)}/policies/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}${query({ operator: operator ? '1' : undefined })}`;

export const policiesApi = {
  list: (connId: string, vhost?: string): Promise<PolicyList> =>
    request<PolicyList>('GET', `${connectionPath(connId)}/policies${query({ vhost })}`),
  save: (
    connId: string,
    vhost: string,
    name: string,
    draft: PolicyDraft,
    operator: boolean,
  ): Promise<{ ok: true }> =>
    request<{ ok: true }>('PUT', policy(connId, vhost, name, operator), draft),
  remove: (connId: string, vhost: string, name: string, operator: boolean): Promise<void> =>
    request<void>('DELETE', policy(connId, vhost, name, operator)),
};
