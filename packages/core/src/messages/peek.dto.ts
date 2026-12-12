import type { GotMessage, MessageProperties } from '../management/resources.dto.js';

/** `requeue` reads and puts the messages back; `consume` removes them. */
export type PeekMode = 'requeue' | 'consume';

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

/** A fetched message with `properties` always an object (the API sends `[]` when there are none). */
export interface PeekedMessage extends Omit<GotMessage, 'properties'> {
  properties: MessageProperties;
}

/**
 * What the message viewer shows. Peek, the stream reader and the live tail all produce it;
 * only `basic.get` knows how many messages are left behind.
 */
export type ViewedMessage = Omit<PeekedMessage, 'message_count'>;
