import type { Arguments } from '@rabbit-ui/core/management/resources.dto';

export interface ExchangeDraft {
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}

export interface QueueDraft {
  type: string;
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
