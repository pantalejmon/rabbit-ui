import type { FederationListResponse } from '@rabbit-ui/core/federation/contract.dto';
import type { UpstreamValue } from '@rabbit-ui/core/federation/upstream.dto';
import type { FederationLink } from '@rabbit-ui/core/management/resources.dto';
import { connectionPath, request } from '@platform/api/http.util';

const named = (connId: string, kind: 'upstreams' | 'upstream-sets', vhost: string, name: string) =>
  `${connectionPath(connId)}/federation/${kind}/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`;

type Saved = { ok: true; created: boolean };

export const federationApi = {
  list: (connId: string): Promise<FederationListResponse> =>
    request<FederationListResponse>('GET', `${connectionPath(connId)}/federation`),
  saveUpstream: (
    connId: string,
    vhost: string,
    name: string,
    value: UpstreamValue,
  ): Promise<Saved> => request<Saved>('PUT', named(connId, 'upstreams', vhost, name), { value }),
  removeUpstream: (connId: string, vhost: string, name: string): Promise<void> =>
    request<void>('DELETE', named(connId, 'upstreams', vhost, name)),
  saveSet: (
    connId: string,
    vhost: string,
    name: string,
    value: Record<string, unknown>[],
  ): Promise<Saved> =>
    request<Saved>('PUT', named(connId, 'upstream-sets', vhost, name), { value }),
  removeSet: (connId: string, vhost: string, name: string): Promise<void> =>
    request<void>('DELETE', named(connId, 'upstream-sets', vhost, name)),
  restartLink: (connId: string, link: FederationLink): Promise<void> =>
    request<void>(
      'POST',
      `${connectionPath(connId)}/federation/links/${encodeURIComponent(link.vhost)}/${encodeURIComponent(link.node)}/${encodeURIComponent(link.id)}/restart`,
    ),
};

export const federationQueryKey = (connId: string): readonly ['federation', string] =>
  ['federation', connId] as const;
