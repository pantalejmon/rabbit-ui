import { checkAmqpUri, parseAmqpUri } from './amqp-uri.logic.js';
import type { FormIssue } from '../platform/form-issue.dto.js';
import type { ShovelForm } from './form.dto.js';

/** Validates a form. Errors block saving; warnings and info explain consequences. */
export function validateShovel(shovelForm: ShovelForm): FormIssue[] {
  const out: FormIssue[] = [];
  const add = (field: string, severity: FormIssue['severity'], message: string) =>
    out.push({ field, severity, message });

  if (!shovelForm.name.trim()) {
    add('name', 'error', 'Name is required');
  }
  if (!shovelForm.vhost) {
    add('vhost', 'error', 'Vhost is required');
  }

  for (const side of ['src', 'dest'] as const) {
    const endpoint = shovelForm[side];
    const label = side === 'src' ? 'Source' : 'Destination';
    const list = endpoint.uris.map((uri) => uri.trim()).filter(Boolean);
    if (list.length === 0) {
      add(`${side}.uris`, 'error', `${label} URI is required`);
    }
    endpoint.uris.forEach((uri, index) => {
      if (!uri.trim()) {
        return;
      }
      for (const uriWarning of checkAmqpUri(uri)) {
        add(`${side}.uris.${index}`, uriWarning.severity, uriWarning.message);
      }
    });
    if (endpoint.protocol === 'amqp10' && !endpoint.name) {
      add(`${side}.name`, 'error', `${label} address is required for AMQP 1.0`);
    }
    if (
      endpoint.protocol === 'amqp091' &&
      endpoint.target === 'exchange' &&
      side === 'src' &&
      !endpoint.name
    ) {
      add('src.name', 'error', 'Source exchange is required');
    }
    if (
      endpoint.protocol === 'amqp091' &&
      endpoint.target === 'queue' &&
      side === 'src' &&
      !endpoint.name
    ) {
      add(
        'src.name',
        'warning',
        'Empty source queue name – the broker will create a server-named queue that nothing publishes to',
      );
    }
  }

  if (shovelForm.src.target === 'exchange') {
    add(
      'src.name',
      'info',
      'Consuming from an exchange: the shovel declares a temporary queue bound with the routing key. Messages published while the shovel is down are lost.',
    );
    if (!shovelForm.src.routingKey && shovelForm.src.protocol === 'amqp091') {
      add(
        'src.routingKey',
        'info',
        'Empty binding key – on a topic exchange use "#" to receive everything',
      );
    }
    if (shovelForm.src.deleteAfter === 'queue-length') {
      add('src.deleteAfter', 'error', '"After current queue length" needs a source queue');
    }
  }
  if (shovelForm.dest.target === 'original') {
    add(
      'dest.target',
      'info',
      'Messages keep their original exchange and routing key – the exchange must exist on the destination.',
    );
  }
  if (
    shovelForm.dest.target === 'queue' &&
    !shovelForm.dest.name &&
    shovelForm.dest.protocol === 'amqp091'
  ) {
    add('dest.name', 'error', 'Destination queue is required');
  }
  if (
    shovelForm.src.prefetchCount !== undefined &&
    (!Number.isInteger(shovelForm.src.prefetchCount) || shovelForm.src.prefetchCount < 1)
  ) {
    add('src.prefetchCount', 'error', 'Prefetch must be a positive integer');
  }
  if (
    typeof shovelForm.src.deleteAfter === 'number' &&
    (!Number.isInteger(shovelForm.src.deleteAfter) || shovelForm.src.deleteAfter < 1)
  ) {
    add('src.deleteAfter', 'error', 'Message count must be a positive integer');
  }
  if (shovelForm.reconnectDelay !== undefined && !(shovelForm.reconnectDelay >= 0)) {
    add('reconnectDelay', 'error', 'Reconnect delay must be ≥ 0');
  }
  if (shovelForm.ackMode === 'no-ack') {
    add(
      'ackMode',
      'warning',
      'no-ack: messages are acknowledged on delivery and are lost if the shovel or destination fails.',
    );
  } else if (shovelForm.ackMode === 'on-publish') {
    add(
      'ackMode',
      'info',
      'on-publish: messages can be lost if the destination broker fails right after receiving them.',
    );
  }
  if (shovelForm.src.deleteAfter !== 'never') {
    add('src.deleteAfter', 'info', 'The shovel deletes itself once done – good for one-off moves.');
  }

  // A shovel from a queue to the same queue on the same broker loops forever.
  try {
    const sourceParts = parseAmqpUri(shovelForm.src.uris[0] ?? '');
    const destinationParts = parseAmqpUri(shovelForm.dest.uris[0] ?? '');
    if (
      sourceParts.host === destinationParts.host &&
      (sourceParts.port ?? 0) === (destinationParts.port ?? 0) &&
      sourceParts.vhost === destinationParts.vhost &&
      shovelForm.src.target === 'queue' &&
      shovelForm.dest.target === 'queue' &&
      shovelForm.src.name &&
      shovelForm.src.name === shovelForm.dest.name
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
