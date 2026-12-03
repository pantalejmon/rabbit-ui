import type { Arguments } from '../management/resources.js';
import { QUEUE_ARGS, type QueueKind } from './queue-arguments.js';

export interface EditIssue {
  field: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface QueueInput {
  name: string;
  type: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}

export interface ExchangeInput {
  name: string;
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}

const RESERVED = /^amq\./;

function checkName(name: string, what: string, out: EditIssue[]) {
  if (!name.trim()) {
    out.push({ field: 'name', severity: 'error', message: `${what} name is required` });
  } else if (RESERVED.test(name)) {
    out.push({
      field: 'name',
      severity: 'error',
      message: 'Names starting with "amq." are reserved by RabbitMQ',
    });
  } else if (name !== name.trim()) {
    out.push({
      field: 'name',
      severity: 'warning',
      message: 'The name has leading or trailing spaces',
    });
  }
  if (new TextEncoder().encode(name).length > 255) {
    out.push({ field: 'name', severity: 'error', message: 'Names are limited to 255 bytes' });
  }
}

export function validateQueue(q: QueueInput): EditIssue[] {
  const out: EditIssue[] = [];
  checkName(q.name, 'Queue', out);
  if (q.type !== 'classic') {
    if (!q.durable) {
      out.push({
        field: 'durable',
        severity: 'error',
        message: `${q.type} queues are always durable`,
      });
    }
    if (q.autoDelete) {
      out.push({
        field: 'autoDelete',
        severity: 'error',
        message: `${q.type} queues cannot be auto-delete`,
      });
    }
  } else if (!q.durable) {
    out.push({
      field: 'durable',
      severity: 'warning',
      message:
        'Transient non-exclusive queues are a deprecated feature – RabbitMQ 4.x rejects them unless explicitly permitted.',
    });
  }
  for (const [key, value] of Object.entries(q.arguments)) {
    if (key === 'x-queue-type') {
      continue;
    }
    const spec = QUEUE_ARGS.find((a) => a.key === key);
    if (!spec) {
      continue;
    }
    if (!spec.appliesTo.includes(q.type)) {
      out.push({
        field: `arguments.${key}`,
        severity: 'error',
        message: `${key} is not supported by ${q.type} queues`,
      });
      continue;
    }
    if (
      spec.type === 'int' &&
      (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    ) {
      out.push({
        field: `arguments.${key}`,
        severity: 'error',
        message: `${spec.label} must be a non-negative integer`,
      });
    }
    if (spec.type === 'enum' && !spec.options!.includes(String(value))) {
      out.push({
        field: `arguments.${key}`,
        severity: 'error',
        message: `${spec.label} must be one of ${spec.options!.join(', ')}`,
      });
    }
    if (spec.type === 'duration' && !/^\d+[YMDhms]$/.test(String(value))) {
      out.push({
        field: `arguments.${key}`,
        severity: 'error',
        message: 'Use a number with a unit: Y, M, D, h, m or s (e.g. 7D)',
      });
    }
  }
  const prio = q.arguments['x-max-priority'];
  if (typeof prio === 'number' && (prio < 1 || prio > 255)) {
    out.push({
      field: 'arguments.x-max-priority',
      severity: 'error',
      message: 'Max priority must be between 1 and 255',
    });
  } else if (typeof prio === 'number' && prio > 10) {
    out.push({
      field: 'arguments.x-max-priority',
      severity: 'warning',
      message: 'More than 10 priorities costs memory and CPU for little benefit',
    });
  }
  if (
    q.arguments['x-dead-letter-strategy'] === 'at-least-once' &&
    q.arguments['x-overflow'] !== 'reject-publish'
  ) {
    out.push({
      field: 'arguments.x-dead-letter-strategy',
      severity: 'warning',
      message: 'at-least-once dead-lettering requires overflow = reject-publish',
    });
  }
  if (q.arguments['x-overflow'] === 'reject-publish-dlx' && q.type === 'quorum') {
    out.push({
      field: 'arguments.x-overflow',
      severity: 'error',
      message: 'reject-publish-dlx is not supported by quorum queues',
    });
  }
  if (q.type === 'quorum' && !('x-delivery-limit' in q.arguments)) {
    out.push({
      field: 'arguments.x-delivery-limit',
      severity: 'info',
      message: 'No delivery limit set – RabbitMQ 4 applies a default of 20 redeliveries.',
    });
  }
  return out;
}

export function validateExchange(x: ExchangeInput): EditIssue[] {
  const out: EditIssue[] = [];
  checkName(x.name, 'Exchange', out);
  if (x.type === 'x-delayed-message' && !x.arguments['x-delayed-type']) {
    out.push({
      field: 'arguments.x-delayed-type',
      severity: 'error',
      message: 'Delayed-message exchanges need x-delayed-type (e.g. direct)',
    });
  }
  if (x.internal) {
    out.push({
      field: 'internal',
      severity: 'info',
      message: 'Internal exchanges only receive messages from other exchanges.',
    });
  }
  if (!x.durable) {
    out.push({
      field: 'durable',
      severity: 'warning',
      message: 'Transient exchanges disappear when the broker restarts.',
    });
  }
  return out;
}

/** Builds queue arguments including `x-queue-type`. */
export function queueArguments(q: QueueInput): Arguments {
  return { ...q.arguments, 'x-queue-type': q.type };
}

/** Destructive actions on these environments require typing the object name. */
export function requiresTypedConfirmation(environment: string | undefined): boolean {
  return environment === 'prod';
}
