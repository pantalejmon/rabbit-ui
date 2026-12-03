import { checkAmqpUri, parseAmqpUri } from './amqp-uri.js';
import type { ShovelForm } from './form.js';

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

  if (!f.name.trim()) {
    add('name', 'error', 'Name is required');
  }
  if (!f.vhost) {
    add('vhost', 'error', 'Vhost is required');
  }

  for (const side of ['src', 'dest'] as const) {
    const e = f[side];
    const label = side === 'src' ? 'Source' : 'Destination';
    const list = e.uris.map((u) => u.trim()).filter(Boolean);
    if (list.length === 0) {
      add(`${side}.uris`, 'error', `${label} URI is required`);
    }
    e.uris.forEach((u, i) => {
      if (!u.trim()) {
        return;
      }
      for (const w of checkAmqpUri(u)) {
        add(`${side}.uris.${i}`, w.severity, w.message);
      }
    });
    if (e.protocol === 'amqp10' && !e.name) {
      add(`${side}.name`, 'error', `${label} address is required for AMQP 1.0`);
    }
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
    if (!f.src.routingKey && f.src.protocol === 'amqp091') {
      add(
        'src.routingKey',
        'info',
        'Empty binding key – on a topic exchange use "#" to receive everything',
      );
    }
    if (f.src.deleteAfter === 'queue-length') {
      add('src.deleteAfter', 'error', '"After current queue length" needs a source queue');
    }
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
  if (f.reconnectDelay !== undefined && !(f.reconnectDelay >= 0)) {
    add('reconnectDelay', 'error', 'Reconnect delay must be ≥ 0');
  }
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
