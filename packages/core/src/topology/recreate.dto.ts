import type { Arguments } from '../management/resources.dto.js';

/**
 * Editing a queue or an exchange (docs/editing.md#editing-queues-and-exchanges). RabbitMQ fixes
 * an object's type, durability and arguments when it is declared, so an edit declares it again
 * and carries over what depends on it: bindings and, for a queue, its messages. A queue keeps
 * its name through a temporary queue – two queues cannot share one.
 */

export type RecreatedObject = 'queue' | 'exchange';

/** A binding to make or remove; `source` is always an exchange. */
export interface BindingSpec {
  source: string;
  destinationType: 'queue' | 'exchange';
  destination: string;
  routingKey: string;
  arguments: Arguments;
}

export type RecreateStep =
  /** Declare `name` with the edited properties. */
  | { kind: 'declare'; object: RecreatedObject; name: string }
  | { kind: 'bind'; binding: BindingSpec }
  | { kind: 'unbind'; binding: BindingSpec }
  /** Move every message of queue `from` to queue `to`, until `from` is empty. */
  | { kind: 'move'; from: string; to: string }
  | { kind: 'delete'; object: RecreatedObject; name: string };

export type StepState = 'pending' | 'running' | 'done' | 'failed';

/** An edit in progress or finished, as `GET …/recreate/:job` reports it. */
export interface RecreateJob {
  id: string;
  object: RecreatedObject;
  vhost: string;
  name: string;
  newName: string;
  status: 'running' | 'done' | 'failed';
  steps: { label: string; state: StepState }[];
  /** Messages moved so far, over all move steps. */
  moved: number;
  /** What failed and what state it left behind. */
  error?: string;
}
