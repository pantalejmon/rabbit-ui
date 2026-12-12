import type { Message } from 'amqplib';
import type { MessageProperties } from '@rabbit-ui/core/management/resources.dto';
import type { ViewedMessage } from '@rabbit-ui/core/messages/peek.dto';

/** UTF-8 sequences are at most this long; a cut may split one. */
const MAX_UTF8_SEQUENCE_BYTES = 4;

const utf8 = new TextDecoder('utf-8', { fatal: true });

function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return utf8.decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * Payload as the Management API's `encoding: auto` returns it: text when it is valid
 * UTF-8, base64 otherwise. A cut through a multi-byte character is trimmed back.
 */
export function payloadOf(
  content: Buffer,
  truncateBytes: number,
): Pick<ViewedMessage, 'payload' | 'payload_encoding' | 'payload_bytes'> {
  const cut = content.subarray(0, truncateBytes);
  const truncated = cut.length < content.length;
  for (let trim = 0; trim < (truncated ? MAX_UTF8_SEQUENCE_BYTES : 1); trim++) {
    const text = decodeUtf8(cut.subarray(0, cut.length - trim));
    if (text !== undefined) {
      return { payload: text, payload_encoding: 'string', payload_bytes: content.length };
    }
  }
  return {
    payload: cut.toString('base64'),
    payload_encoding: 'base64',
    payload_bytes: content.length,
  };
}

function isTyped(value: object): value is { '!': string; value: unknown } {
  return '!' in value && 'value' in value;
}

/**
 * amqplib decodes some field-table values into objects (`{ '!': 'timestamp', value }`)
 * and byte arrays into Buffers. The Management API shows them as plain JSON – so do we.
 */
export function plainHeaderValue(value: unknown): unknown {
  if (Buffer.isBuffer(value)) {
    return decodeUtf8(value) ?? value.toString('base64');
  }
  if (Array.isArray(value)) {
    return value.map(plainHeaderValue);
  }
  if (typeof value === 'object' && value !== null) {
    if (isTyped(value)) {
      if (value['!'] === 'decimal') {
        const decimal = value.value as { places: number; digits: number };
        return decimal.digits / 10 ** decimal.places;
      }
      return plainHeaderValue(value.value);
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, fieldValue]) => [key, plainHeaderValue(fieldValue)]),
    );
  }
  return value;
}

/** amqplib property name → Management API property name. */
const PROPERTY_NAMES = {
  contentType: 'content_type',
  contentEncoding: 'content_encoding',
  deliveryMode: 'delivery_mode',
  priority: 'priority',
  correlationId: 'correlation_id',
  replyTo: 'reply_to',
  expiration: 'expiration',
  messageId: 'message_id',
  timestamp: 'timestamp',
  type: 'type',
  userId: 'user_id',
  appId: 'app_id',
} as const;

function propertiesOf(message: Message): MessageProperties {
  const source = message.properties as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [from, to] of Object.entries(PROPERTY_NAMES)) {
    if (source[from] !== undefined) {
      out[to] = source[from];
    }
  }
  const headers = source.headers;
  if (typeof headers === 'object' && headers !== null && Object.keys(headers).length > 0) {
    out.headers = plainHeaderValue(headers);
  }
  return out as MessageProperties;
}

/** An AMQP delivery in the shape the message viewer shows. */
export function toViewedMessage(message: Message, truncateBytes: number): ViewedMessage {
  return {
    ...payloadOf(message.content, truncateBytes),
    redelivered: message.fields.redelivered,
    exchange: message.fields.exchange,
    routing_key: message.fields.routingKey,
    properties: propertiesOf(message),
  };
}
