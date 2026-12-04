import { ClientNode } from './ClientNode';
import { ExchangeNode } from './ExchangeNode';
import { QueueNode } from './QueueNode';
import { RemoteNode } from './RemoteNode';

export const nodeTypes = {
  exchange: ExchangeNode,
  queue: QueueNode,
  remote: RemoteNode,
  client: ClientNode,
};
