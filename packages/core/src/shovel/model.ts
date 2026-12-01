import type { ShovelStatus } from '../types.js';
import { checkAmqpUri, parseAmqpUri, redactAmqpUri } from './uri.js';

/** Raw value of a dynamic shovel runtime parameter (`/api/parameters/shovel/{vhost}/{name}`). */
export type ShovelValue = Record<string, unknown>;

export type ShovelProtocol = 'amqp091' | 'amqp10';
export type AckMode = 'on-confirm' | 'on-publish' | 'no-ack';
/** `never`, `queue-length` (messages present when the shovel starts) or a message count. */
export type DeleteAfter = 'never' | 'queue-length' | number;

export interface ShovelEndpointForm {
  protocol: ShovelProtocol;
  /** Several URIs = failover list, tried in random order. */
  uris: string[];
  /** Source: queue | exchange | address. Destination: also `original` (keep exchange & key). */
  target: 'queue' | 'exchange' | 'address' | 'original';
  /** Queue, exchange or AMQP 1.0 address. */
  name: string;
  /** Source: binding key of the temporary queue. Destination: routing key override. */
  routingKey: string;
  /** Use existing queues/exchanges only – do not declare them. */
  predeclared: boolean;
}

export interface ShovelForm {
  name: string;
  /** Vhost the shovel definition lives in (not necessarily the one it reads from). */
  vhost: string;
  src: ShovelEndpointForm & { prefetchCount?: number | undefined; deleteAfter: DeleteAfter };
  dest: ShovelEndpointForm & { addForwardHeaders: boolean; addTimestampHeader: boolean };
  ackMode: AckMode;
  /** Seconds between reconnect attempts. */
  reconnectDelay?: number | undefined;
  /** Keys rabbit-ui does not model – preserved verbatim on save. */
  extra: ShovelValue;
}

const MODELLED = new Set([
  'src-protocol',
  'src-uri',
  'src-queue',
  'src-exchange',
  'src-exchange-key',
  'src-address',
  'src-prefetch-count',
  'src-delete-after',
  'src-predeclared',
  'dest-protocol',
  'dest-uri',
  'dest-queue',
  'dest-exchange',
  'dest-exchange-key',
  'dest-address',
  'dest-add-forward-headers',
  'dest-add-timestamp-header',
  'dest-predeclared',
  'ack-mode',
  'reconnect-delay',
]);

export function emptyShovelForm(vhost = '/'): ShovelForm {
  return {
    name: '',
    vhost,
    src: {
      protocol: 'amqp091',
      uris: ['amqp://'],
      target: 'queue',
      name: '',
      routingKey: '',
      predeclared: false,
      deleteAfter: 'never',
    },
    dest: {
      protocol: 'amqp091',
      uris: [''],
      target: 'queue',
      name: '',
      routingKey: '',
      predeclared: false,
      addForwardHeaders: false,
      addTimestampHeader: false,
    },
    ackMode: 'on-confirm',
    extra: {},
  };
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const uris = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []);

function parseDeleteAfter(v: unknown): DeleteAfter {
  if (typeof v === 'number') return v;
  if (v === 'queue-length') return 'queue-length';
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return 'never';
}

/** Parameter value → form. Unknown keys end up in `extra`. */
export function shovelFormFromValue(name: string, vhost: string, v: ShovelValue): ShovelForm {
  const srcProto: ShovelProtocol = v['src-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const destProto: ShovelProtocol = v['dest-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const srcTarget = srcProto === 'amqp10' ? 'address' : 'src-exchange' in v ? 'exchange' : 'queue';
  const destTarget =
    destProto === 'amqp10'
      ? 'address'
      : 'dest-exchange' in v
        ? 'exchange'
        : 'dest-queue' in v
          ? 'queue'
          : 'original';
  const extra = Object.fromEntries(Object.entries(v).filter(([k]) => !MODELLED.has(k)));
  return {
    name,
    vhost,
    src: {
      protocol: srcProto,
      uris: uris(v['src-uri']),
      target: srcTarget,
      name:
        str(
          v[
            srcTarget === 'address'
              ? 'src-address'
              : srcTarget === 'exchange'
                ? 'src-exchange'
                : 'src-queue'
          ],
        ) ?? '',
      routingKey: str(v['src-exchange-key']) ?? '',
      predeclared: v['src-predeclared'] === true,
      prefetchCount:
        typeof v['src-prefetch-count'] === 'number' ? v['src-prefetch-count'] : undefined,
      deleteAfter: parseDeleteAfter(v['src-delete-after']),
    },
    dest: {
      protocol: destProto,
      uris: uris(v['dest-uri']),
      target: destTarget,
      name:
        destTarget === 'original'
          ? ''
          : (str(
              v[
                destTarget === 'address'
                  ? 'dest-address'
                  : destTarget === 'exchange'
                    ? 'dest-exchange'
                    : 'dest-queue'
              ],
            ) ?? ''),
      routingKey: str(v['dest-exchange-key']) ?? '',
      predeclared: v['dest-predeclared'] === true,
      addForwardHeaders: v['dest-add-forward-headers'] === true,
      addTimestampHeader: v['dest-add-timestamp-header'] === true,
    },
    ackMode:
      (['on-confirm', 'on-publish', 'no-ack'] as const).find((m) => m === v['ack-mode']) ??
      'on-confirm',
    reconnectDelay: typeof v['reconnect-delay'] === 'number' ? v['reconnect-delay'] : undefined,
    extra,
  };
}

/** Form → parameter value accepted by `PUT /api/parameters/shovel/…`. */
export function shovelValueFromForm(f: ShovelForm): ShovelValue {
  const v: ShovelValue = { ...f.extra };
  const uriValue = (list: string[]) => {
    const clean = list.map((u) => u.trim()).filter(Boolean);
    return clean.length === 1 ? clean[0] : clean;
  };

  v['src-protocol'] = f.src.protocol;
  v['src-uri'] = uriValue(f.src.uris);
  if (f.src.protocol === 'amqp10') v['src-address'] = f.src.name;
  else if (f.src.target === 'exchange') {
    v['src-exchange'] = f.src.name;
    if (f.src.routingKey) v['src-exchange-key'] = f.src.routingKey;
  } else v['src-queue'] = f.src.name;
  if (f.src.prefetchCount !== undefined) v['src-prefetch-count'] = f.src.prefetchCount;
  if (f.src.deleteAfter !== 'never') v['src-delete-after'] = f.src.deleteAfter;
  if (f.src.predeclared && f.src.protocol === 'amqp091') v['src-predeclared'] = true;

  v['dest-protocol'] = f.dest.protocol;
  v['dest-uri'] = uriValue(f.dest.uris);
  if (f.dest.protocol === 'amqp10') v['dest-address'] = f.dest.name;
  else if (f.dest.target === 'exchange') {
    v['dest-exchange'] = f.dest.name;
    if (f.dest.routingKey) v['dest-exchange-key'] = f.dest.routingKey;
  } else if (f.dest.target === 'queue') v['dest-queue'] = f.dest.name;
  if (f.dest.predeclared && f.dest.protocol === 'amqp091') v['dest-predeclared'] = true;
  if (f.dest.addForwardHeaders) v['dest-add-forward-headers'] = true;
  if (f.dest.addTimestampHeader) v['dest-add-timestamp-header'] = true;

  v['ack-mode'] = f.ackMode;
  if (f.reconnectDelay !== undefined) v['reconnect-delay'] = f.reconnectDelay;
  return v;
}

export interface ShovelIssue {
  /** Form path, e.g. `src.uris.0`, `dest.name`, `name`. */
  field: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

/** Validates a form. Errors block saving; warnings and info explain consequences. */
export function validateShovel(f: ShovelForm): ShovelIssue[] {
  const out: ShovelIssue[] = [];
  const add = (field: string, severity: ShovelIssue['severity'], message: string) =>
    out.push({ field, severity, message });

  if (!f.name.trim()) add('name', 'error', 'Name is required');
  if (!f.vhost) add('vhost', 'error', 'Vhost is required');

  for (const side of ['src', 'dest'] as const) {
    const e = f[side];
    const label = side === 'src' ? 'Source' : 'Destination';
    const list = e.uris.map((u) => u.trim()).filter(Boolean);
    if (list.length === 0) add(`${side}.uris`, 'error', `${label} URI is required`);
    e.uris.forEach((u, i) => {
      if (!u.trim()) return;
      for (const w of checkAmqpUri(u)) add(`${side}.uris.${i}`, w.severity, w.message);
    });
    if (e.protocol === 'amqp10' && !e.name)
      add(`${side}.name`, 'error', `${label} address is required for AMQP 1.0`);
    if (e.protocol === 'amqp091' && e.target === 'exchange' && side === 'src' && !e.name) {
      add('src.name', 'error', 'Source exchange is required');
    }
    if (e.protocol === 'amqp091' && e.target === 'queue' && side === 'src' && !e.name) {
      add(
        'src.name',
        'warning',
        'Empty source queue name – the broker will create a server-named queue that nothing publishes to',
      );
    }
  }

  if (f.src.target === 'exchange') {
    add(
      'src.name',
      'info',
      'Consuming from an exchange: the shovel declares a temporary queue bound with the routing key. Messages published while the shovel is down are lost.',
    );
    if (!f.src.routingKey && f.src.protocol === 'amqp091')
      add(
        'src.routingKey',
        'info',
        'Empty binding key – on a topic exchange use "#" to receive everything',
      );
    if (f.src.deleteAfter === 'queue-length')
      add('src.deleteAfter', 'error', '"After current queue length" needs a source queue');
  }
  if (f.dest.target === 'original') {
    add(
      'dest.target',
      'info',
      'Messages keep their original exchange and routing key – the exchange must exist on the destination.',
    );
  }
  if (f.dest.target === 'queue' && !f.dest.name && f.dest.protocol === 'amqp091') {
    add('dest.name', 'error', 'Destination queue is required');
  }
  if (
    f.src.prefetchCount !== undefined &&
    (!Number.isInteger(f.src.prefetchCount) || f.src.prefetchCount < 1)
  ) {
    add('src.prefetchCount', 'error', 'Prefetch must be a positive integer');
  }
  if (
    typeof f.src.deleteAfter === 'number' &&
    (!Number.isInteger(f.src.deleteAfter) || f.src.deleteAfter < 1)
  ) {
    add('src.deleteAfter', 'error', 'Message count must be a positive integer');
  }
  if (f.reconnectDelay !== undefined && !(f.reconnectDelay >= 0))
    add('reconnectDelay', 'error', 'Reconnect delay must be ≥ 0');
  if (f.ackMode === 'no-ack') {
    add(
      'ackMode',
      'warning',
      'no-ack: messages are acknowledged on delivery and are lost if the shovel or destination fails.',
    );
  } else if (f.ackMode === 'on-publish') {
    add(
      'ackMode',
      'info',
      'on-publish: messages can be lost if the destination broker fails right after receiving them.',
    );
  }
  if (f.src.deleteAfter !== 'never') {
    add('src.deleteAfter', 'info', 'The shovel deletes itself once done – good for one-off moves.');
  }

  // A shovel from a queue to the same queue on the same broker loops forever.
  try {
    const s = parseAmqpUri(f.src.uris[0] ?? '');
    const d = parseAmqpUri(f.dest.uris[0] ?? '');
    if (
      s.host === d.host &&
      (s.port ?? 0) === (d.port ?? 0) &&
      s.vhost === d.vhost &&
      f.src.target === 'queue' &&
      f.dest.target === 'queue' &&
      f.src.name &&
      f.src.name === f.dest.name
    ) {
      add(
        'dest.name',
        'error',
        'Source and destination are the same queue – the shovel would loop forever.',
      );
    }
  } catch {
    /* reported above */
  }
  return out;
}

export function hasErrors(issues: readonly ShovelIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}

/** Copy of a parameter value with passwords in every URI replaced by `***`. */
export function redactShovelValue(v: ShovelValue): ShovelValue {
  const out: ShovelValue = { ...v };
  for (const key of ['src-uri', 'dest-uri']) {
    const u = v[key];
    if (typeof u === 'string') out[key] = redactAmqpUri(u);
    else if (Array.isArray(u)) out[key] = u.map((x) => redactAmqpUri(String(x)));
  }
  return out;
}

// ------------------------------------------------------- list = defs + status

export type ShovelState = 'running' | 'starting' | 'terminated' | 'pending' | 'unknown';

export interface ShovelRow {
  name: string;
  vhost: string;
  type: 'dynamic' | 'static';
  /** Redacted definition. Missing for static shovels and when the user may not read parameters. */
  definition?: ShovelValue;
  status?: ShovelStatus;
  /** `pending` = defined, but the broker reports no status yet (still connecting). */
  state: ShovelState;
}

/**
 * Combines definitions (`/api/parameters/shovel`) with status (`/api/shovels`).
 * Either list may be missing – the user may lack the tag for one of them.
 */
export function mergeShovels(
  definitions: ReadonlyArray<{ name: string; vhost: string; value: ShovelValue }> | undefined,
  statuses: readonly ShovelStatus[] | undefined,
): ShovelRow[] {
  const rows = new Map<string, ShovelRow>();
  const key = (vhost: string, name: string) => `${vhost}\0${name}`;
  for (const d of definitions ?? []) {
    rows.set(key(d.vhost, d.name), {
      name: d.name,
      vhost: d.vhost,
      type: 'dynamic',
      definition: redactShovelValue(d.value),
      state: statuses ? 'pending' : 'unknown',
    });
  }
  for (const s of statuses ?? []) {
    const k = key(s.vhost, s.name);
    const row = rows.get(k);
    const state: ShovelState = ['running', 'starting', 'terminated'].includes(s.state)
      ? (s.state as ShovelState)
      : 'unknown';
    if (row) {
      row.status = s;
      row.state = state;
    } else {
      rows.set(k, {
        name: s.name,
        vhost: s.vhost,
        type: s.type === 'static' ? 'static' : 'dynamic',
        status: s,
        state,
      });
    }
  }
  return [...rows.values()].sort(
    (a, b) => a.vhost.localeCompare(b.vhost) || a.name.localeCompare(b.name),
  );
}
