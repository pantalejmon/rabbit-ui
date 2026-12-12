import type {
  MoveRequest,
  MoveResult,
  PeekRequest,
  PeekResult,
  PublishRequest,
  PublishResult,
  StreamReadRequest,
  StreamReadResult,
} from '@rabbit-ui/core/messages/contract.dto';
import { connectionPath, request } from '@platform/api/http.util';

export const messagesApi = {
  publish: (connId: string, req: PublishRequest) =>
    request<PublishResult>('POST', `${connectionPath(connId)}/messages/publish`, req),
  peek: (connId: string, req: PeekRequest) =>
    request<PeekResult>('POST', `${connectionPath(connId)}/messages/peek`, req),
  readStream: (connId: string, req: StreamReadRequest) =>
    request<StreamReadResult>('POST', `${connectionPath(connId)}/messages/stream`, req),
  move: (connId: string, req: MoveRequest) =>
    request<MoveResult>('POST', `${connectionPath(connId)}/messages/move`, req),
  tailUrl: (connId: string, params: { vhost: string; exchange: string; pattern: string }) =>
    `${connectionPath(connId)}/messages/tail?${new URLSearchParams(params)}`,
};
