import type { Policy } from '@rabbit-ui/core/management/resources.dto';
import { connectionPath, query, request } from '@platform/api/http.util';

export interface PolicyList {
  policies: Policy[];
  operatorPolicies: Policy[];
  operatorAvailable: boolean;
}

export type PolicyDraft = Omit<Policy, 'name' | 'vhost'>;

const policy = (connId: string, vhost: string, name: string, operator: boolean) =>
  `${connectionPath(connId)}/policies/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}${query({ operator: operator ? '1' : undefined })}`;

export const policiesApi = {
  list: (connId: string, vhost?: string) =>
    request<PolicyList>('GET', `${connectionPath(connId)}/policies${query({ vhost })}`),
  save: (connId: string, vhost: string, name: string, draft: PolicyDraft, operator: boolean) =>
    request<{ ok: true }>('PUT', policy(connId, vhost, name, operator), draft),
  remove: (connId: string, vhost: string, name: string, operator: boolean) =>
    request<void>('DELETE', policy(connId, vhost, name, operator)),
};
