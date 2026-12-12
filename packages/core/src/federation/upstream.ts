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

function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function upstreamFormFromValue(
  name: string,
  vhost: string,
  upstreamValue: UpstreamValue,
): UpstreamForm {
  const uri = upstreamValue['uri'];
  const ackMode = upstreamValue['ack-mode'];
  const form: UpstreamForm = {
    name,
    vhost,
    uris: Array.isArray(uri) ? uri.map(String) : [typeof uri === 'string' ? uri : ''],
    exchange: typeof upstreamValue['exchange'] === 'string' ? upstreamValue['exchange'] : '',
    queue: typeof upstreamValue['queue'] === 'string' ? upstreamValue['queue'] : '',
    ackMode: ACK_MODES.find((mode) => mode === ackMode) ?? 'on-confirm',
    trustUserId: upstreamValue['trust-user-id'] === true,
    extra: Object.fromEntries(
      Object.entries(upstreamValue).filter(([field]) => !MODELLED.has(field)),
    ),
  };
  for (const [field, key] of Object.entries(NUMBER_KEYS) as [keyof typeof NUMBER_KEYS, string][]) {
    form[field] = numberOf(upstreamValue[key]);
  }
  return form;
}

export function upstreamValueFromForm(upstreamForm: UpstreamForm): UpstreamValue {
  const uris = upstreamForm.uris.map((uri) => uri.trim()).filter(Boolean);
  const value: UpstreamValue = {
    ...upstreamForm.extra,
    uri: uris.length === 1 ? uris[0] : uris,
    ...(upstreamForm.exchange && { exchange: upstreamForm.exchange }),
    ...(upstreamForm.queue && { queue: upstreamForm.queue }),
    'ack-mode': upstreamForm.ackMode,
    ...(upstreamForm.trustUserId && { 'trust-user-id': true }),
  };
  for (const [field, key] of Object.entries(NUMBER_KEYS) as [keyof typeof NUMBER_KEYS, string][]) {
    const fieldValue = upstreamForm[field];
    if (fieldValue !== undefined) {
      value[key] = fieldValue;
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
export function validateUpstream(upstreamForm: UpstreamForm): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (field: string, severity: FormIssue['severity'], message: string) =>
    issues.push({ field, severity, message });

  if (!upstreamForm.name.trim()) {
    add('name', 'error', 'Name is required');
  }
  if (!upstreamForm.vhost) {
    add('vhost', 'error', 'Vhost is required');
  }
  if (upstreamForm.uris.every((uri) => !uri.trim())) {
    add('uris', 'error', 'Upstream URI is required');
  }
  upstreamForm.uris.forEach((uri, index) => {
    if (!uri.trim()) {
      return;
    }
    for (const uriWarning of checkAmqpUri(uri)) {
      add(`uris.${index}`, uriWarning.severity, uriWarning.message);
    }
  });
  for (const field of Object.keys(NUMBER_KEYS) as (keyof typeof NUMBER_KEYS)[]) {
    const fieldValue = upstreamForm[field];
    if (
      fieldValue !== undefined &&
      (!Number.isInteger(fieldValue) || fieldValue < NUMBER_MINIMUM[field])
    ) {
      add(field, 'error', `Must be a whole number of at least ${NUMBER_MINIMUM[field]}`);
    }
  }
  if (upstreamForm.ackMode === 'no-ack') {
    add(
      'ackMode',
      'warning',
      'No acknowledgements – messages in flight are lost when the link breaks',
    );
  }
  return issues;
}
