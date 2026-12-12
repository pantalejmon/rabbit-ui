import type { Arguments } from '@rabbit-ui/core/management/resources.dto';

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

/** The editor's lines for existing arguments, except the keys in `skip`; one empty line if none. */
export function argumentRows(args: Arguments, skip: readonly string[] = []): ArgumentRow[] {
  const rows = Object.entries(args)
    .filter(([key]) => !skip.includes(key))
    .map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
    }));
  return rows.length > 0 ? rows : [{ key: '', value: '' }];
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
