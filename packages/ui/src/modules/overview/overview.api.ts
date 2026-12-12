import type { Node, Overview } from '@rabbit-ui/core/management/resources.dto';
import type { Attention } from '@rabbit-ui/core/overview/attention.dto';
import { connectionPath, request } from '@platform/api/http.util';

export const overviewApi = {
  overview: (connId: string) => request<Overview>('GET', `${connectionPath(connId)}/overview`),
  nodes: (connId: string) => request<Node[]>('GET', `${connectionPath(connId)}/nodes`),
  attention: (connId: string) => request<Attention>('GET', `${connectionPath(connId)}/attention`),
};
