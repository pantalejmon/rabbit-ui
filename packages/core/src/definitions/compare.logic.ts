import type { Definitions } from '../management/resources.dto.js';
import { MASK, redactAmqpUri } from '../shovels/amqp-uri.logic.js';
import type { CompareAction, CompareItem, CompareKind, CompareScope } from './compare.dto.js';
import { canonical, comparableShape, definitionKey, definitionLabel } from './diff.logic.js';
import type { AnyRecord } from './any-record.dto.js';

const LISTS = [
  ['exchanges', 'exchange'],
  ['queues', 'queue'],
  ['bindings', 'binding'],
  ['policies', 'policy'],
  ['parameters', 'parameter'],
] as const satisfies ReadonlyArray<readonly [keyof Definitions, CompareKind]>;

/** Why the scope cannot be compared, or `undefined` when it can. */
export function compareScopeError(scope: CompareScope): string | undefined {
  return (scope.sourceVhost === undefined) !== (scope.targetVhost === undefined)
    ? 'Pick a virtual host on both sides, or on neither'
    : undefined;
}

const isBuiltinExchange = (name: string) => name === '' || name.startsWith('amq.');

/** Objects the broker declares for itself, e.g. federation's upstream exchange and queue. */
const isInternal = (record: AnyRecord) => {
  const args = record.arguments as AnyRecord | undefined;
  return args !== undefined && 'x-internal-purpose' in args;
};

/** A classic queue may or may not carry `x-queue-type: classic` depending on how it was read. */
function normalizeQueue(record: AnyRecord): AnyRecord {
  const args = { ...((record.arguments as AnyRecord | undefined) ?? {}) };
  if (args['x-queue-type'] === 'classic') {
    delete args['x-queue-type'];
  }
  return { ...record, arguments: args };
}

/** Every `amqp(s)://` string inside a value with its password replaced by `***`. */
export function redactUris(value: unknown): unknown {
  if (typeof value === 'string') {
    return /^amqps?:\/\//i.test(value) ? redactAmqpUri(value) : value;
  }
  if (Array.isArray(value)) {
    return value.map(redactUris);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [key, redactUris(entryValue)]),
    );
  }
  return value;
}

const hasMask = (value: unknown) => JSON.stringify(value ?? null).includes(MASK);

/** The items of one side that a topology comparison looks at, in `vhost` when given. */
function items(defs: Definitions, kind: CompareKind, list: keyof Definitions, vhost?: string) {
  return ((defs[list] as AnyRecord[] | undefined) ?? [])
    .filter((record) => vhost === undefined || record.vhost === vhost)
    .filter((record) => {
      switch (kind) {
        case 'exchange':
          return !isBuiltinExchange(String(record.name ?? '')) && !isInternal(record);
        case 'queue':
          return !isInternal(record);
        case 'binding':
          // the default exchange's implicit bindings are not definitions
          return record.source !== '';
        default:
          return true;
      }
    });
}

/**
 * What is compared – not what is exported: an alignment file keeps `x-queue-type: classic`,
 * which matters in a vhost whose default queue type is not classic. RabbitMQ 4.2+ exports
 * exchanges without `internal` (docs/compatibility.md); missing means not internal.
 */
function comparable(kind: CompareKind, record: AnyRecord): AnyRecord {
  if (kind === 'queue') {
    return normalizeQueue(record);
  }
  if (kind === 'exchange') {
    return { ...record, internal: record.internal ?? false };
  }
  return kind === 'parameter' ? (redactUris(record) as AnyRecord) : record;
}

function changedFields(kind: CompareKind, source: AnyRecord, target: AnyRecord): string[] {
  const sourceShape = comparableShape(kind, source) ?? {};
  const targetShape = comparableShape(kind, target) ?? {};
  return Object.keys(sourceShape).filter(
    (field) => canonical(sourceShape[field]) !== canonical(targetShape[field]),
  );
}

/**
 * Compares the topology of `source` (how it should be) with `target` (what is to be aligned):
 * exchanges, queues, bindings, policies and runtime parameters. With a vhost on both sides the
 * source's objects are compared as if they lived in the target's vhost. Passwords in parameter
 * URIs are masked on both sides before comparing, so a live snapshot (masked) and a file (not)
 * compare equal.
 */
export function compareTopology(
  source: Definitions,
  target: Definitions,
  scope: CompareScope = {},
): CompareItem[] {
  const error = compareScopeError(scope);
  if (error) {
    throw new Error(error);
  }
  const { sourceVhost, targetVhost } = scope;
  const out: CompareItem[] = [];
  for (const [list, kind] of LISTS) {
    const moved = items(source, kind, list, sourceVhost).map((record) =>
      targetVhost === undefined ? record : { ...record, vhost: targetVhost },
    );
    const theirs = new Map(
      items(target, kind, list, targetVhost).map((record) => [definitionKey(kind, record), record]),
    );

    for (const record of moved) {
      const key = definitionKey(kind, record);
      const theirEntry = theirs.get(key);
      theirs.delete(key);
      const label = definitionLabel(kind, record);
      if (!theirEntry) {
        out.push({
          kind,
          key,
          label,
          status: 'only-source',
          action: hasMask(record) ? 'manual' : 'import',
          source: record,
        });
        continue;
      }
      const fields = changedFields(kind, comparable(kind, record), comparable(kind, theirEntry));
      if (fields.length === 0) {
        out.push({
          kind,
          key,
          label,
          status: 'same',
          action: 'none',
          source: record,
          target: theirEntry,
        });
        continue;
      }
      const action: CompareAction =
        kind === 'queue' || kind === 'exchange'
          ? 'recreate'
          : hasMask(record)
            ? 'manual'
            : 'import';
      out.push({
        kind,
        key,
        label,
        status: 'changed',
        action,
        fields,
        source: record,
        target: theirEntry,
      });
    }
    for (const [key, record] of theirs) {
      out.push({
        kind,
        key,
        label: definitionLabel(kind, record),
        status: 'only-target',
        action: 'manual',
        target: record,
      });
    }
  }
  return out;
}

/**
 * A definitions file that, imported into the target, creates and updates what the comparison
 * marked `import`. Deletions, queue and exchange changes (`recreate`) and masked parameters are
 * not in it – definitions import cannot do them.
 */
export function alignmentDefinitions(compared: readonly CompareItem[]): Definitions {
  const out: Record<string, AnyRecord[]> = {};
  for (const [list, kind] of LISTS) {
    const picked = compared
      .filter((item) => item.kind === kind && item.action === 'import' && item.source !== undefined)
      .map((item) => item.source!);
    if (picked.length > 0) {
      out[list] = picked;
    }
  }
  return out as Definitions;
}
