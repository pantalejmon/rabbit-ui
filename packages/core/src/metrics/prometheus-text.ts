/** One sample of the Prometheus text exposition format (docs/topology.md#prometheus). */
export interface Sample {
  name: string;
  labels: Readonly<Record<string, string>>;
  value: number;
}

const INFINITY: Record<string, number> = {
  '+Inf': Infinity,
  Inf: Infinity,
  '-Inf': -Infinity,
};

function parseValue(token: string): number {
  return INFINITY[token] ?? Number(token);
}

/** Reads a quoted label value starting after its opening quote; returns the value and the index after the closing quote. */
function readQuoted(line: string, start: number): [string, number] | undefined {
  let value = '';
  for (let index = start; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      return [value, index + 1];
    }
    if (char === '\\') {
      const next = line[++index];
      value += next === 'n' ? '\n' : (next ?? '');
    } else {
      value += char;
    }
  }
  return undefined;
}

/** `{a="1",b="2"}` from `start` (the brace); returns the labels and the index after `}`. */
function readLabels(line: string, start: number): [Record<string, string>, number] | undefined {
  const labels: Record<string, string> = {};
  let index = start + 1;
  while (index < line.length) {
    while (line[index] === ' ' || line[index] === ',') {
      index++;
    }
    if (line[index] === '}') {
      return [labels, index + 1];
    }
    const eq = line.indexOf('=', index);
    if (eq < 0 || line[eq + 1] !== '"') {
      return undefined;
    }
    const quoted = readQuoted(line, eq + 2);
    if (!quoted) {
      return undefined;
    }
    labels[line.slice(index, eq).trim()] = quoted[0];
    index = quoted[1];
  }
  return undefined;
}

function parseLine(line: string, wanted: (name: string) => boolean): Sample | undefined {
  const nameEnd = line.search(/[{\s]/);
  if (nameEnd <= 0) {
    return undefined;
  }
  const name = line.slice(0, nameEnd);
  if (!wanted(name)) {
    return undefined;
  }
  let labels: Record<string, string> = {};
  let rest = nameEnd;
  if (line[nameEnd] === '{') {
    const read = readLabels(line, nameEnd);
    if (!read) {
      return undefined;
    }
    [labels, rest] = read;
  }
  // value, then an optional timestamp
  const value = parseValue(line.slice(rest).trim().split(/\s+/)[0] ?? '');
  return Number.isNaN(value) ? undefined : { name, labels, value };
}

/**
 * Parses what a `/metrics` endpoint returns. Lines that are not valid samples – comments, type
 * hints, anything malformed – are skipped: the caller works with the metrics it recognises.
 * `wanted` filters by metric name before labels are parsed, which keeps large scrapes cheap.
 */
export function parsePrometheusText(
  text: string,
  wanted: (name: string) => boolean = () => true,
): Sample[] {
  const samples: Sample[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) {
      continue;
    }
    const sample = parseLine(line, wanted);
    if (sample) {
      samples.push(sample);
    }
  }
  return samples;
}
