import type { Node, Overview } from '@rabbit-ui/core/management/resources.dto';
import type { Attention } from '@rabbit-ui/core/overview/attention.dto';
import { connectionPath, request } from '@platform/api/http.util';

export const overviewApi = {
  overview: (connId: string): Promise<Overview> =>
    request<Overview>('GET', `${connectionPath(connId)}/overview`),
  nodes: (connId: string): Promise<Node[]> =>
    request<Node[]>('GET', `${connectionPath(connId)}/nodes`),
  attention: (connId: string): Promise<Attention> =>
    request<Attention>('GET', `${connectionPath(connId)}/attention`),
};
