import type { FormIssue } from '../platform/form-issue.js';
import { checkAmqpUri } from '../shovels/amqp-uri.js';
import type { AckMode } from '../shovels/form.js';

/** Raw value of a `federation-upstream` runtime parameter. */
export type UpstreamValue = Record<string, unknown>;

/** The parameter fields that hold broker URIs. */
export const UPSTREAM_URI_KEYS = ['uri'] as const;

/**
 * An upstream as the editor shows it (docs/federation.md#upstreams). Unset numbers are left out
 * of the parameter, so the broker's defaults apply.
 */
export interface UpstreamForm {
  name: string;
  vhost: string;
  /** Several URIs = failover list. */
  uris: string[];
  /** Upstream exchange to federate from; empty = the same name as the federated exchange. */
  exchange: string;
  /** Upstream queue to federate from; empty = the same name as the federated queue. */
  queue: string;
  ackMode: AckMode;
  prefetchCount?: number | undefined;
  /** Seconds between reconnect attempts. */
  reconnectDelay?: number | undefined;
  /** Exchanges only: how many federation links a message may cross. */
  maxHops?: number | undefined;
  /** Exchanges only: ms the upstream's internal queue lives without its link. */
  expires?: number | undefined;
  /** Exchanges only: ms messages wait in the upstream's internal queue. */
  messageTtl?: number | undefined;
  trustUserId: boolean;
  /** Keys rabbit-ui does not model – preserved verbatim on save. */
  extra: UpstreamValue;
}

const NUMBER_KEYS = {
  prefetchCount: 'prefetch-count',
  reconnectDelay: 'reconnect-delay',
  maxHops: 'max-hops',
  expires: 'expires',
  messageTtl: 'message-ttl',
} as const satisfies Partial<Record<keyof UpstreamForm, string>>;

const MODELLED = new Set<string>([
  'uri',
  'exchange',
  'queue',
  'ack-mode',
  'trust-user-id',
  ...Object.values(NUMBER_KEYS),
]);

const ACK_MODES: readonly AckMode[] = ['on-confirm', 'on-publish', 'no-ack'];

export function emptyUpstreamForm(vhost = '/'): UpstreamForm {
  return {
    name: '',
    vhost,
    uris: [''],
    exchange: '',
    queue: '',
    ackMode: 'on-confirm',
    trustUserId: false,
    extra: {},
  };
}

function numberOf(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export function upstreamFormFromValue(name: string, vhost: string, v: UpstreamValue): UpstreamForm {
  const uri = v['uri'];
  const ackMode = v['ack-mode'];
  const form: UpstreamForm = {
    name,
    vhost,
    uris: Array.isArray(uri) ? uri.map(String) : [typeof uri === 'string' ? uri : ''],
    exchange: typeof v['exchange'] === 'string' ? v['exchange'] : '',
    queue: typeof v['queue'] === 'string' ? v['queue'] : '',
    ackMode: ACK_MODES.find((m) => m === ackMode) ?? 'on-confirm',
    trustUserId: v['trust-user-id'] === true,
    extra: Object.fromEntries(Object.entries(v).filter(([k]) => !MODELLED.has(k))),
  };
  for (const [field, key] of Object.entries(NUMBER_KEYS) as [keyof typeof NUMBER_KEYS, string][]) {
    form[field] = numberOf(v[key]);
  }
  return form;
}

export function upstreamValueFromForm(f: UpstreamForm): UpstreamValue {
  const uris = f.uris.map((u) => u.trim()).filter(Boolean);
  const value: UpstreamValue = {
    ...f.extra,
    uri: uris.length === 1 ? uris[0] : uris,
    ...(f.exchange && { exchange: f.exchange }),
    ...(f.queue && { queue: f.queue }),
    'ack-mode': f.ackMode,
    ...(f.trustUserId && { 'trust-user-id': true }),
  };
  for (const [field, key] of Object.entries(NUMBER_KEYS) as [keyof typeof NUMBER_KEYS, string][]) {
    const n = f[field];
    if (n !== undefined) {
      value[key] = n;
    }
  }
  return value;
}

/** The least value of each number; anything below is an error. */
const NUMBER_MINIMUM: Record<keyof typeof NUMBER_KEYS, number> = {
  prefetchCount: 1,
  reconnectDelay: 0,
  maxHops: 1,
  expires: 1,
  messageTtl: 0,
};

/** Validates a form. Errors block saving; warnings and info explain consequences. */
export function validateUpstream(f: UpstreamForm): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (field: string, severity: FormIssue['severity'], message: string) =>
    issues.push({ field, severity, message });

  if (!f.name.trim()) {
    add('name', 'error', 'Name is required');
  }
  if (!f.vhost) {
    add('vhost', 'error', 'Vhost is required');
  }
  if (f.uris.every((u) => !u.trim())) {
    add('uris', 'error', 'Upstream URI is required');
  }
  f.uris.forEach((u, i) => {
    if (!u.trim()) {
      return;
    }
    for (const w of checkAmqpUri(u)) {
      add(`uris.${i}`, w.severity, w.message);
    }
  });
  for (const field of Object.keys(NUMBER_KEYS) as (keyof typeof NUMBER_KEYS)[]) {
    const n = f[field];
    if (n !== undefined && (!Number.isInteger(n) || n < NUMBER_MINIMUM[field])) {
      add(field, 'error', `Must be a whole number of at least ${NUMBER_MINIMUM[field]}`);
    }
  }
  if (f.ackMode === 'no-ack') {
    add(
      'ackMode',
      'warning',
      'No acknowledgements – messages in flight are lost when the link breaks',
    );
  }
  return issues;
}
