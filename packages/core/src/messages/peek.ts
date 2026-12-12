import type { GetAckMode, GotMessage, MessageProperties, Queue } from '../management/resources.js';
import { versionAtLeast } from '../management/version.js';

/** `requeue` reads and puts the messages back; `consume` removes them. */
export type PeekMode = 'requeue' | 'consume';

export const PEEK_ACK_MODE: Record<PeekMode, GetAckMode> = {
  requeue: 'ack_requeue_true',
  consume: 'ack_requeue_false',
};

/** What the queue looks like, as far as peeking is concerned. */
export interface PeekTarget {
  type: string;
  brokerVersion: string | undefined;
  /** `x-delivery-limit` argument or `delivery-limit` policy key, when set. */
  deliveryLimit?: number;
  consumers?: number;
}

export interface PeekSideEffect {
  severity: 'warn' | 'info';
  message: string;
}

/**
 * Since RabbitMQ 4.3, a quorum queue counts returned messages separately
 * (`x-acquired-count`) and only failed deliveries towards `delivery-limit`.
 * Up to 4.2 every requeue raises `x-delivery-count` and counts – verified on
 * 3.13 to 4.4 by the integration tests.
 */
const QUORUM_RETURNS_COUNTED_UNTIL = '4.3.0';

/** The queue's delivery-limit: the `x-delivery-limit` argument wins over the policy key. */
export function deliveryLimitOf(
  queue: Pick<Queue, 'arguments' | 'effective_policy_definition'>,
): number | undefined {
  const fromArgument = queue.arguments?.['x-delivery-limit'];
  if (typeof fromArgument === 'number') {
    return fromArgument;
  }
  const fromPolicy = queue.effective_policy_definition?.['delivery-limit'];
  return typeof fromPolicy === 'number' ? fromPolicy : undefined;
}

/** Why a queue cannot be peeked at all, or undefined when it can. */
export function peekUnsupported(type: string): string | undefined {
  return type === 'stream'
    ? 'Streams cannot be read with basic.get. The stream reader reads them from an offset and leaves them unchanged.'
    : undefined;
}

/** The side effects of fetching messages this way, most serious first. */
export function peekSideEffects(target: PeekTarget, mode: PeekMode): PeekSideEffect[] {
  if (mode === 'consume') {
    return [
      {
        severity: 'warn',
        message: 'The messages are acknowledged and removed from the queue. This cannot be undone.',
      },
    ];
  }
  const effects: PeekSideEffect[] = [];
  const quorum = target.type === 'quorum';
  const countsReturns =
    quorum &&
    (target.brokerVersion === undefined ||
      !versionAtLeast(target.brokerVersion, QUORUM_RETURNS_COUNTED_UNTIL));
  if (countsReturns) {
    effects.push({
      severity: 'warn',
      message:
        target.deliveryLimit !== undefined
          ? `Each peek raises the delivery count. After ${target.deliveryLimit} the message is dead-lettered or dropped (delivery-limit).`
          : 'Each peek raises the delivery count; with a delivery-limit the message is eventually dead-lettered or dropped.',
    });
  } else if (quorum) {
    effects.push({
      severity: 'info',
      message:
        'Each peek raises the x-acquired-count header. It does not count towards delivery-limit on this broker version.',
    });
  }
  effects.push({
    severity: 'warn',
    message:
      'Messages are fetched and put back: they are marked as redelivered, and their order can change – a consumer may see them in a different order.',
  });
  if ((target.consumers ?? 0) > 0) {
    effects.push({
      severity: 'info',
      message:
        'The queue has consumers. Messages they hold unacknowledged are not visible, and fetched messages are invisible to them until put back.',
    });
  }
  return effects;
}

/** A fetched message with `properties` always an object (the API sends `[]` when there are none). */
export interface PeekedMessage extends Omit<GotMessage, 'properties'> {
  properties: MessageProperties;
}

/**
 * What the message viewer shows. Peek, the stream reader and the live tail all produce it;
 * only `basic.get` knows how many messages are left behind.
 */
export type ViewedMessage = Omit<PeekedMessage, 'message_count'>;

export function normaliseGotMessage(gotMessage: GotMessage): PeekedMessage {
  return {
    ...gotMessage,
    properties: Array.isArray(gotMessage.properties) ? {} : gotMessage.properties,
  };
}
