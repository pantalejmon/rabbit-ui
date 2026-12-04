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

export function definitionKey(kind: DefinitionKind, o: AnyRecord): string {
  const s = (k: string) => String(o[k] ?? '');
  switch (kind) {
    case 'vhost':
    case 'user':
      return s('name');
    case 'permission':
      return `${s('vhost')}|${s('user')}`;
    case 'binding':
      return `${s('vhost')}|${s('source')}|${s('destination_type')}|${s('destination')}|${s('routing_key')}|${JSON.stringify(o.arguments ?? {})}`;
    case 'parameter':
      return `${s('vhost')}|${s('component')}|${s('name')}`;
    default:
      return `${s('vhost')}|${s('name')}`;
  }
}

/** How an item is named in lists: `name · vhost`, `source → destination [key] · vhost`, … */
export function definitionLabel(kind: DefinitionKind, o: AnyRecord): string {
  const s = (k: string) => String(o[k] ?? '');
  switch (kind) {
    case 'vhost':
    case 'user':
      return s('name');
    case 'permission':
      return `${s('user')} @ ${s('vhost')}`;
    case 'binding':
      return `${s('source') || '(default)'} → ${s('destination')}${s('routing_key') ? ` [${s('routing_key')}]` : ''} · ${s('vhost')}`;
    case 'parameter':
      return `${s('component')} ${s('name')} · ${s('vhost')}`;
    default:
      return `${s('name')} · ${s('vhost')}`;
  }
}

/** The fields that matter for equality (ignores runtime / version noise). */
export function comparableShape(
  kind: DefinitionKind,
  o: AnyRecord,
): Record<string, unknown> | null {
  const pick = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
  switch (kind) {
    case 'exchange':
      // RabbitMQ 4.2+ exports leave `internal` out (docs/compatibility.md): missing is false
      return {
        ...pick('type', 'durable', 'auto_delete', 'arguments'),
        internal: o.internal ?? false,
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
export function canonical(v: unknown): string {
  if (Array.isArray(v)) {
    return `[${v.map(canonical).join(',')}]`;
  }
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as AnyRecord)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as AnyRecord)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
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
    for (const o of (current[list] as AnyRecord[] | undefined) ?? []) {
      now.set(definitionKey(kind, o), o);
    }
    for (const o of (incoming[list] as AnyRecord[] | undefined) ?? []) {
      const key = definitionKey(kind, o);
      const existing = now.get(key);
      let status: DiffStatus = 'create';
      let detail: string | undefined;
      if (existing) {
        if (canonical(comparableShape(kind, o)) === canonical(comparableShape(kind, existing))) {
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
        label: definitionLabel(kind, o),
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
      out[list] = items.map((o) => ('vhost' in o ? o : { ...o, vhost }));
    }
  }
  return out as Definitions;
}

/** Keeps only the selected items (by `kind:key`) for a partial import. */
export function selectDefinitions(defs: Definitions, selected: ReadonlySet<string>): Definitions {
  const out: Definitions = {};
  for (const [list, kind] of LISTS) {
    const items = (defs[list] as AnyRecord[] | undefined)?.filter((o) =>
      selected.has(`${kind}:${definitionKey(kind, o)}`),
    );
    if (items?.length) {
      (out as AnyRecord)[list] = items;
    }
  }
  return out;
}

/** Definitions export as the management API would produce for one vhost, from a cluster-wide export. */
export function definitionsForVhost(defs: Definitions, vhost: string): Definitions {
  const inV = (o: { vhost: string }) => o.vhost === vhost;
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
