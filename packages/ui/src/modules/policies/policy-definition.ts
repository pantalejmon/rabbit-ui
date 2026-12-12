import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import { POLICY_KEYS } from '@rabbit-ui/core/policies/policy-keys.constants';
import type { PolicyKeySpec } from '@rabbit-ui/core/policies/policy-keys.dto';
import { coerceArg } from '@rabbit-ui/core/topology/queue-arguments.logic';

export const APPLY_TO = [
  'queues',
  'exchanges',
  'all',
  'classic_queues',
  'quorum_queues',
  'streams',
] as const;

export const APPLY_TO_LABEL: Record<string, string> = {
  queues: 'Queues',
  exchanges: 'Exchanges',
  all: 'All',
  classic_queues: 'Classic queues',
  quorum_queues: 'Quorum queues',
  streams: 'Streams',
};

/** One key/value line of the definition editor; values are edited as text. */
export interface DefinitionRow {
  key: string;
  value: string;
}

export function definitionRows(definition: Arguments | undefined): DefinitionRow[] {
  const rows = Object.entries(definition ?? {}).map(([key, value]) => ({
    key,
    value: typeof value === 'object' ? JSON.stringify(value) : String(value),
  }));
  return rows.length > 0 ? rows : [{ key: '', value: '' }];
}

/** Typed definition: known keys are coerced to their type, unknown numeric text becomes a number. */
export function definitionFromRows(rows: readonly DefinitionRow[]): Arguments {
  const definition: Arguments = {};
  for (const { key, value } of rows) {
    if (!key) {
      continue;
    }
    const spec = specOf(key);
    definition[key] = spec
      ? coerceArg(spec, value)
      : value !== '' && !Number.isNaN(Number(value))
        ? Number(value)
        : value;
  }
  return definition;
}

export function specOf(key: string): PolicyKeySpec | undefined {
  return POLICY_KEYS.find((spec) => spec.key === key);
}

/** Keys that make sense for `apply-to`; operator policies accept only a subset. */
export function keysFor(applyTo: string, operator: boolean): PolicyKeySpec[] {
  return POLICY_KEYS.filter(
    (spec) =>
      (!operator || spec.operator) &&
      (spec.appliesTo === 'all' ||
        applyTo === 'all' ||
        (spec.appliesTo === 'exchanges') === (applyTo === 'exchanges')),
  );
}

/** The browser's error for an invalid pattern, or undefined. */
export function patternError(pattern: string): string | undefined {
  try {
    new RegExp(pattern);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}
