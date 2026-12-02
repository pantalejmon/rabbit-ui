import type { Node, Overview } from '@rabbit-ui/core/management/resources';
import { connectionPath, request } from '@platform/api/http';

export const overviewApi = {
  overview: (connId: string) => request<Overview>('GET', `${connectionPath(connId)}/overview`),
  nodes: (connId: string) => request<Node[]>('GET', `${connectionPath(connId)}/nodes`),
};
