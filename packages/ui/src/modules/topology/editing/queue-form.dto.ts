import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';
import type { ArgumentRow } from './raw-arguments.dto';

/** What the queue form edits: known arguments as fields (`values`), the rest as raw lines. */
export interface QueueFormState {
  name: string;
  kind: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  values: Record<string, string>;
  raw: ArgumentRow[];
}

export interface QueueDraftInput {
  name: string;
  type: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}
