import type { TopologySnapshot } from '@rabbit-ui/core/definitions/compare.dto';
import type { DiffItem } from '@rabbit-ui/core/definitions/diff.dto';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import { connectionPath, query, request } from '@platform/api/http.util';

export const definitionsApi = {
  export: (connId: string, vhost?: string) =>
    request<Definitions>('GET', `${connectionPath(connId)}/definitions${query({ vhost })}`),
  snapshot: (connId: string, vhost?: string) =>
    request<TopologySnapshot>(
      'GET',
      `${connectionPath(connId)}/definitions/snapshot${query({ vhost })}`,
    ),
  preview: (connId: string, definitions: Definitions, vhost?: string) =>
    request<{ items: DiffItem[] }>('POST', `${connectionPath(connId)}/definitions/preview`, {
      definitions,
      vhost,
    }),
  import: (connId: string, definitions: Definitions, selected: string[], vhost?: string) =>
    request<{ ok: true; imported: number }>(
      'POST',
      `${connectionPath(connId)}/definitions/import`,
      { definitions, selected, vhost },
    ),
};
