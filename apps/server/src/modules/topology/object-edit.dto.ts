import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';

export interface ExchangeDraft {
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}

export interface QueueDraft {
  type: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}

export interface BindingRef {
  vhost: string;
  source: string;
  destinationType: 'queue' | 'exchange';
  destination: string;
}
