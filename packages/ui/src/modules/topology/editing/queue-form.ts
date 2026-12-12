import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { coerceArg, QUEUE_ARGS } from '@rabbit-ui/core/topology/queue-arguments.logic';
import type { ArgSpec, QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';
import { parseArguments, type ArgumentRow } from './raw-arguments';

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

const KINDS: ReadonlySet<string> = new Set(['classic', 'quorum', 'stream']);

export const specsFor = (kind: QueueKind): ArgSpec[] =>
  QUEUE_ARGS.filter((spec) => spec.appliesTo.includes(kind));

export function emptyQueueForm(kind: QueueKind): QueueFormState {
  return { name: '', kind, durable: true, autoDelete: false, values: {}, raw: [] };
}

const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/** The form of an existing queue: its arguments split into fields and raw lines. */
export function queueFormOf(node: TopologyNode): QueueFormState {
  const kind = (KINDS.has(node.type) ? node.type : 'classic') as QueueKind;
  const fields = new Set(specsFor(kind).map((spec) => spec.key));
  const values: Record<string, string> = {};
  const raw: ArgumentRow[] = [];
  for (const [key, value] of Object.entries(node.arguments)) {
    if (key === 'x-queue-type') {
      continue;
    }
    if (fields.has(key)) {
      values[key] = asText(value);
    } else {
      raw.push({ key, value: asText(value) });
    }
  }
  return {
    name: node.name,
    kind,
    durable: node.durable,
    autoDelete: node.autoDelete,
    values,
    raw,
  };
}

/** What the server takes; only classic queues may be transient or auto-delete. */
export function queueDraftOf(state: QueueFormState): QueueDraftInput {
  const args = parseArguments(state.raw);
  for (const spec of specsFor(state.kind)) {
    const value = state.values[spec.key];
    if (value !== undefined && value !== '' && !(spec.type === 'bool' && value === 'false')) {
      args[spec.key] = coerceArg(spec, value);
    }
  }
  const classic = state.kind === 'classic';
  return {
    name: state.name,
    type: state.kind,
    durable: classic ? state.durable : true,
    autoDelete: classic ? state.autoDelete : false,
    arguments: args,
  };
}
