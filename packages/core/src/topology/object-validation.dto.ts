import type { Arguments } from '../management/resources.dto.js';
import type { QueueKind } from './queue-arguments.dto.js';

export interface EditIssue {
  field: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface QueueInput {
  name: string;
  type: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}

export interface ExchangeInput {
  name: string;
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}
