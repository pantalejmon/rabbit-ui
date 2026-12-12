import type { Arguments, Policy } from '../management/resources.js';
import type { NodeKind } from '../topology/model.js';

export interface PolicyTarget {
  kind: NodeKind;
  name: string;
  /** Queue type – needed for `classic_queues`, `quorum_queues`, `streams`. */
  queueType?: string | undefined;
}

/** Whether a policy's `apply-to` covers the object. */
export function appliesTo(applyTo: string, target: PolicyTarget): boolean {
  switch (applyTo) {
    case 'all':
      return true;
    case 'exchanges':
      return target.kind === 'exchange';
    case 'queues':
      return target.kind === 'queue';
    case 'classic_queues':
      return target.kind === 'queue' && (target.queueType ?? 'classic') === 'classic';
    case 'quorum_queues':
      return target.kind === 'queue' && target.queueType === 'quorum';
    case 'streams':
      return target.kind === 'queue' && target.queueType === 'stream';
    default:
      return false;
  }
}

const regexCache = new Map<string, RegExp | null>();

function compile(pattern: string): RegExp | null {
  let re = regexCache.get(pattern);
  if (re === undefined) {
    try {
      // RabbitMQ uses PCRE (Erlang `re`); JS regex covers the patterns people write.
      re = new RegExp(pattern);
    } catch {
      re = null;
    }
    regexCache.set(pattern, re);
  }
  return re;
}

export interface PolicyMatch {
  policy: Policy;
  /** Other policies with the same top priority – the broker's choice between them is unspecified. */
  tiedWith: Policy[];
}

/**
 * Finds the policy RabbitMQ would apply: matching pattern and `apply-to`,
 * highest priority wins. Only one policy applies – definitions are not merged.
 */
export function matchPolicy(
  target: PolicyTarget,
  policies: readonly Policy[],
): PolicyMatch | undefined {
  const matching = policies.filter(
    (policy) => appliesTo(policy['apply-to'], target) && compile(policy.pattern)?.test(target.name),
  );
  if (matching.length === 0) {
    return undefined;
  }
  const top = Math.max(...matching.map((policy) => policy.priority));
  const best = matching
    .filter((policy) => policy.priority === top)
    .sort((leftPolicy, rightPolicy) => leftPolicy.name.localeCompare(rightPolicy.name));
  return { policy: best[0]!, tiedWith: best.slice(1) };
}

/** Keys where an operator policy caps the user policy with the lower value. */
const NUMERIC_CAPS = new Set([
  'max-length',
  'max-length-bytes',
  'message-ttl',
  'expires',
  'delivery-limit',
  'max-in-memory-length',
  'max-in-memory-bytes',
  'target-group-size',
]);

/**
 * Combines a user policy with an operator policy the way RabbitMQ does for
 * numeric limits: the stricter (lower) value wins; other operator keys override.
 */
export function mergePolicyDefinitions(
  policy: Arguments | undefined,
  operator: Arguments | undefined,
): Arguments {
  const out: Arguments = { ...(policy ?? {}) };
  for (const [key, value] of Object.entries(operator ?? {})) {
    const current = out[key];
    out[key] =
      NUMERIC_CAPS.has(key) && typeof current === 'number' && typeof value === 'number'
        ? Math.min(current, value)
        : value;
  }
  return out;
}
