import type { Definitions } from '../management/resources.js';

export type DefinitionKind =
  'vhost' | 'user' | 'permission' | 'exchange' | 'queue' | 'binding' | 'policy' | 'parameter';

export type DiffStatus = 'create' | 'same' | 'update' | 'conflict';

export interface DiffItem {
  kind: DefinitionKind;
  /** Stable key, unique per kind. */
  key: string;
  label: string;
  status: DiffStatus;
  /** Why it is a conflict / what changes. */
  detail?: string;
}

type AnyRecord = Record<string, unknown>;

const LISTS: Array<[keyof Definitions, DefinitionKind]> = [
  ['vhosts', 'vhost'],
  ['users', 'user'],
  ['permissions', 'permission'],
  ['exchanges', 'exchange'],
  ['queues', 'queue'],
  ['bindings', 'binding'],
  ['policies', 'policy'],
  ['parameters', 'parameter'],
];

export function definitionKey(kind: DefinitionKind, record: AnyRecord): string {
  const field = (key: string) => String(record[key] ?? '');
  switch (kind) {
    case 'vhost':
    case 'user':
      return field('name');
    case 'permission':
      return `${field('vhost')}|${field('user')}`;
    case 'binding':
      return `${field('vhost')}|${field('source')}|${field('destination_type')}|${field('destination')}|${field('routing_key')}|${JSON.stringify(record.arguments ?? {})}`;
    case 'parameter':
      return `${field('vhost')}|${field('component')}|${field('name')}`;
    default:
      return `${field('vhost')}|${field('name')}`;
  }
}

/** How an item is named in lists: `name · vhost`, `source → destination [key] · vhost`, … */
export function definitionLabel(kind: DefinitionKind, record: AnyRecord): string {
  const field = (key: string) => String(record[key] ?? '');
  switch (kind) {
    case 'vhost':
    case 'user':
      return field('name');
    case 'permission':
      return `${field('user')} @ ${field('vhost')}`;
    case 'binding':
      return `${field('source') || '(default)'} → ${field('destination')}${field('routing_key') ? ` [${field('routing_key')}]` : ''} · ${field('vhost')}`;
    case 'parameter':
      return `${field('component')} ${field('name')} · ${field('vhost')}`;
    default:
      return `${field('name')} · ${field('vhost')}`;
  }
}

/** The fields that matter for equality (ignores runtime / version noise). */
export function comparableShape(
  kind: DefinitionKind,
  record: AnyRecord,
): Record<string, unknown> | null {
  const pick = (...keys: string[]) =>
    Object.fromEntries(keys.map((key) => [key, record[key] ?? null]));
  switch (kind) {
    case 'exchange':
      // RabbitMQ 4.2+ exports leave `internal` out (docs/compatibility.md): missing is false
      return {
        ...pick('type', 'durable', 'auto_delete', 'arguments'),
        internal: record.internal ?? false,
      };
    case 'queue':
      return pick('durable', 'auto_delete', 'arguments');
    case 'policy':
      return pick('pattern', 'apply-to', 'priority', 'definition');
    case 'permission':
      return pick('configure', 'write', 'read');
    case 'user':
      return pick('tags', 'password_hash');
    case 'parameter':
      return pick('value');
    default:
      return null;
  }
}

/** JSON with object keys sorted, so equal values give equal strings. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as AnyRecord)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as AnyRecord)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Compares definitions to import with the broker's current ones.
 *
 * - `create`: not on the broker yet
 * - `same`: identical – import is a no-op
 * - `update`: policies, permissions, users and parameters are overwritten by import
 * - `conflict`: queues / exchanges cannot be redeclared with different properties –
 *   RabbitMQ silently keeps the existing object (the import still reports
 *   success); they must be deleted and recreated
 */
export function diffDefinitions(incoming: Definitions, current: Definitions): DiffItem[] {
  const out: DiffItem[] = [];
  for (const [list, kind] of LISTS) {
    const now = new Map<string, AnyRecord>();
    for (const record of (current[list] as AnyRecord[] | undefined) ?? []) {
      now.set(definitionKey(kind, record), record);
    }
    for (const record of (incoming[list] as AnyRecord[] | undefined) ?? []) {
      const key = definitionKey(kind, record);
      const existing = now.get(key);
      let status: DiffStatus = 'create';
      let detail: string | undefined;
      if (existing) {
        if (
          canonical(comparableShape(kind, record)) === canonical(comparableShape(kind, existing))
        ) {
          status = 'same';
        } else if (kind === 'queue' || kind === 'exchange') {
          status = 'conflict';
          detail = `Exists with different properties. RabbitMQ keeps the existing one and silently skips it on import (reports success). Delete and recreate to apply.`;
        } else {
          status = 'update';
          detail = 'Will be overwritten';
        }
      }
      out.push({
        kind,
        key,
        label: definitionLabel(kind, record),
        status,
        ...(detail ? { detail } : {}),
      });
    }
  }
  return out;
}

/**
 * Per-vhost exports (`/api/definitions/{vhost}`) omit the `vhost` field. Puts it
 * back so items compare equal to a cluster-wide export.
 */
export function withVhost(defs: Definitions, vhost: string): Definitions {
  const out: AnyRecord = { ...defs };
  for (const [list] of LISTS) {
    const items = defs[list] as AnyRecord[] | undefined;
    if (Array.isArray(items) && list !== 'vhosts' && list !== 'users') {
      out[list] = items.map((item) => ('vhost' in item ? item : { ...item, vhost }));
    }
  }
  return out as Definitions;
}

/** Keeps only the selected items (by `kind:key`) for a partial import. */
export function selectDefinitions(defs: Definitions, selected: ReadonlySet<string>): Definitions {
  const out: Definitions = {};
  for (const [list, kind] of LISTS) {
    const items = (defs[list] as AnyRecord[] | undefined)?.filter((record) =>
      selected.has(`${kind}:${definitionKey(kind, record)}`),
    );
    if (items?.length) {
      (out as AnyRecord)[list] = items;
    }
  }
  return out;
}

/** Definitions export as the management API would produce for one vhost, from a cluster-wide export. */
export function definitionsForVhost(defs: Definitions, vhost: string): Definitions {
  const inV = (scoped: { vhost: string }) => scoped.vhost === vhost;
  return {
    ...(defs.rabbit_version ? { rabbit_version: defs.rabbit_version } : {}),
    ...(defs.rabbitmq_version ? { rabbitmq_version: defs.rabbitmq_version } : {}),
    exchanges: (defs.exchanges ?? []).filter(inV),
    queues: (defs.queues ?? []).filter(inV),
    bindings: (defs.bindings ?? []).filter(inV),
    policies: (defs.policies ?? []).filter(inV),
    parameters: (defs.parameters ?? []).filter(inV),
  };
}
