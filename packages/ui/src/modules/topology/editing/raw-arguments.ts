import type { Arguments } from '@rabbit-ui/core/management/resources';

/** One key/value line of a free-form argument editor; values are edited as text. */
export interface ArgumentRow {
  key: string;
  value: string;
}

/** Typed arguments: `true`/`false` become booleans, numeric text becomes a number. */
export function parseArguments(rows: readonly ArgumentRow[]): Arguments {
  const args: Arguments = {};
  for (const { key, value } of rows) {
    const name = key.trim();
    if (!name) {
      continue;
    }
    args[name] = parseValue(value);
  }
  return args;
}

function parseValue(value: string): unknown {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return value !== '' && !Number.isNaN(Number(value)) ? Number(value) : value;
}
