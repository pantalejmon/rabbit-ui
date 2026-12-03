import type {
  PeekRequest,
  PeekResult,
  PublishRequest,
  PublishResult,
} from '@rabbit-ui/core/messages/contract';
import { connectionPath, request } from '@platform/api/http';

export const messagesApi = {
  publish: (connId: string, req: PublishRequest) =>
    request<PublishResult>('POST', `${connectionPath(connId)}/messages/publish`, req),
  peek: (connId: string, req: PeekRequest) =>
    request<PeekResult>('POST', `${connectionPath(connId)}/messages/peek`, req),
};
