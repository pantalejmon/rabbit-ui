import type { TopologyNode } from './model.js';

export interface QueueLengthLimit {
  /** Maximum number of ready messages. */
  limit: number;
  /** Where the value in force comes from. */
  source: 'argument' | 'policy';
}

const numeric = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

/**
 * The message-count limit in force on a queue. With both an `x-max-length` argument and a
 * `max-length` policy key the lower one applies (RabbitMQ: "the smaller of the two values is
 * used"); operator policies are already folded into `effectivePolicy` the same way. Streams have
 * no message-count limit.
 */
export function queueLengthLimit(node: TopologyNode): QueueLengthLimit | undefined {
  if (node.kind !== 'queue' || node.type === 'stream') {
    return undefined;
  }
  const argument = numeric(node.arguments['x-max-length']);
  const policy = numeric(node.effectivePolicy['max-length']);
  if (argument === undefined && policy === undefined) {
    return undefined;
  }
  if (policy === undefined || (argument !== undefined && argument <= policy)) {
    return { limit: argument!, source: 'argument' };
  }
  return { limit: policy, source: 'policy' };
}
