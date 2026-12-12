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

export function validateQueue(queueInput: QueueInput): EditIssue[] {
  const out: EditIssue[] = [];
  checkName(queueInput.name, 'Queue', out);
  if (queueInput.type !== 'classic') {
    if (!queueInput.durable) {
      out.push({
        field: 'durable',
        severity: 'error',
        message: `${queueInput.type} queues are always durable`,
      });
    }
    if (queueInput.autoDelete) {
      out.push({
        field: 'autoDelete',
        severity: 'error',
        message: `${queueInput.type} queues cannot be auto-delete`,
      });
    }
  } else if (!queueInput.durable) {
    out.push({
      field: 'durable',
      severity: 'warning',
      message:
        'Transient non-exclusive queues are a deprecated feature – RabbitMQ 4.x rejects them unless explicitly permitted.',
    });
  }
  for (const [key, value] of Object.entries(queueInput.arguments)) {
    if (key === 'x-queue-type') {
      continue;
    }
    const spec = QUEUE_ARGS.find((argSpec) => argSpec.key === key);
    if (!spec) {
      continue;
    }
    if (!spec.appliesTo.includes(queueInput.type)) {
      out.push({
        field: `arguments.${key}`,
        severity: 'error',
        message: `${key} is not supported by ${queueInput.type} queues`,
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
  const prio = queueInput.arguments['x-max-priority'];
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
    queueInput.arguments['x-dead-letter-strategy'] === 'at-least-once' &&
    queueInput.arguments['x-overflow'] !== 'reject-publish'
  ) {
    out.push({
      field: 'arguments.x-dead-letter-strategy',
      severity: 'warning',
      message: 'at-least-once dead-lettering requires overflow = reject-publish',
    });
  }
  if (queueInput.arguments['x-overflow'] === 'reject-publish-dlx' && queueInput.type === 'quorum') {
    out.push({
      field: 'arguments.x-overflow',
      severity: 'error',
      message: 'reject-publish-dlx is not supported by quorum queues',
    });
  }
  if (queueInput.type === 'quorum' && !('x-delivery-limit' in queueInput.arguments)) {
    out.push({
      field: 'arguments.x-delivery-limit',
      severity: 'info',
      message: 'No delivery limit set – RabbitMQ 4 applies a default of 20 redeliveries.',
    });
  }
  return out;
}

export function validateExchange(exchangeInput: ExchangeInput): EditIssue[] {
  const out: EditIssue[] = [];
  checkName(exchangeInput.name, 'Exchange', out);
  if (exchangeInput.type === 'x-delayed-message' && !exchangeInput.arguments['x-delayed-type']) {
    out.push({
      field: 'arguments.x-delayed-type',
      severity: 'error',
      message: 'Delayed-message exchanges need x-delayed-type (e.g. direct)',
    });
  }
  if (exchangeInput.internal) {
    out.push({
      field: 'internal',
      severity: 'info',
      message: 'Internal exchanges only receive messages from other exchanges.',
    });
  }
  if (!exchangeInput.durable) {
    out.push({
      field: 'durable',
      severity: 'warning',
      message: 'Transient exchanges disappear when the broker restarts.',
    });
  }
  return out;
}

/** Builds queue arguments including `x-queue-type`. */
export function queueArguments(queueInput: QueueInput): Arguments {
  return { ...queueInput.arguments, 'x-queue-type': queueInput.type };
}

/** Destructive actions on these environments require typing the object name. */
export function requiresTypedConfirmation(environment: string | undefined): boolean {
  return environment === 'prod';
}
