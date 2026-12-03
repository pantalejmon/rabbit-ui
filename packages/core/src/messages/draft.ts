import type { MessageProperties, PublishBody } from '../management/resources.js';
import { isBase64 } from './payload.js';

export type HeaderType = 'string' | 'number' | 'boolean';

/** One row of the header editor; the value is typed text until it is published. */
export interface HeaderRow {
  key: string;
  type: HeaderType;
  value: string;
}

/** How the payload text is meant: JSON is validated, base64 is sent as binary. */
export type PayloadFormat = 'json' | 'text' | 'base64';

/** Basic properties as form text; empty means "not set". */
export interface DraftProperties {
  contentType: string;
  contentEncoding: string;
  persistent: boolean;
  priority: string;
  correlationId: string;
  replyTo: string;
  /** Per-message TTL in milliseconds. */
  expiration: string;
  messageId: string;
  type: string;
  appId: string;
  userId: string;
  /** Sets the timestamp property to the publish time. */
  timestamp: boolean;
}

/** Everything the publisher form holds for one message (templates included). */
export interface MessageDraft {
  /** Empty = the default exchange. */
  exchange: string;
  routingKey: string;
  properties: DraftProperties;
  headers: HeaderRow[];
  payload: string;
  payloadFormat: PayloadFormat;
}

export interface DraftIssue {
  /** Form path, e.g. `payload`, `properties.priority`, `headers.2`. */
  field: string;
  message: string;
}

/** AMQP 0-9-1 priorities are one octet; RabbitMQ caps queues at 255 levels. */
export const MAX_PRIORITY = 255;
const JSON_CONTENT_TYPE = 'application/json';

export function emptyDraft(): MessageDraft {
  return {
    exchange: '',
    routingKey: '',
    properties: {
      contentType: JSON_CONTENT_TYPE,
      contentEncoding: '',
      persistent: true,
      priority: '',
      correlationId: '',
      replyTo: '',
      expiration: '',
      messageId: '',
      type: '',
      appId: '',
      userId: '',
      timestamp: false,
    },
    headers: [],
    payload: '{}',
    payloadFormat: 'json',
  };
}

const isNonNegativeInteger = (text: string) => /^\d+$/.test(text.trim());

/** Problems that would make the broker reject the message or publish something unintended. */
export function validateDraft(draft: MessageDraft): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const p = draft.properties;
  if (
    p.priority.trim() &&
    !(isNonNegativeInteger(p.priority) && Number(p.priority) <= MAX_PRIORITY)
  ) {
    issues.push({
      field: 'properties.priority',
      message: `Priority must be a whole number from 0 to ${MAX_PRIORITY}`,
    });
  }
  if (p.expiration.trim() && !isNonNegativeInteger(p.expiration)) {
    issues.push({
      field: 'properties.expiration',
      message: 'Expiration is a TTL in milliseconds – a whole number',
    });
  }
  const seen = new Set<string>();
  draft.headers.forEach((h, i) => {
    const field = `headers.${i}`;
    if (!h.key.trim()) {
      issues.push({ field, message: 'Header name is required' });
    } else if (seen.has(h.key)) {
      issues.push({ field, message: `Header "${h.key}" is set twice` });
    }
    seen.add(h.key);
    if (h.type === 'number' && (h.value.trim() === '' || !Number.isFinite(Number(h.value)))) {
      issues.push({ field, message: `"${h.key}" is not a number` });
    }
    if (h.type === 'boolean' && h.value !== 'true' && h.value !== 'false') {
      issues.push({ field, message: `"${h.key}" must be true or false` });
    }
  });
  if (draft.payloadFormat === 'json') {
    try {
      JSON.parse(draft.payload);
    } catch (e) {
      issues.push({ field: 'payload', message: `Invalid JSON: ${(e as Error).message}` });
    }
  }
  if (draft.payloadFormat === 'base64' && !isBase64(draft.payload)) {
    issues.push({ field: 'payload', message: 'Payload is not valid base64' });
  }
  return issues;
}

function headerValue(h: HeaderRow): unknown {
  switch (h.type) {
    case 'number':
      return Number(h.value);
    case 'boolean':
      return h.value === 'true';
    case 'string':
      return h.value;
  }
}

/** Typed header rows → header table. Call after `validateDraft` reported nothing. */
export function headersFromRows(rows: readonly HeaderRow[]): Record<string, unknown> {
  return Object.fromEntries(rows.map((h) => [h.key, headerValue(h)]));
}

/** Header table → editor rows; values that are neither text, number nor boolean become JSON text. */
export function rowsFromHeaders(headers: Record<string, unknown> | undefined): HeaderRow[] {
  return Object.entries(headers ?? {}).map(([key, value]) => {
    if (typeof value === 'number') {
      return { key, type: 'number', value: String(value) };
    }
    if (typeof value === 'boolean') {
      return { key, type: 'boolean', value: String(value) };
    }
    return {
      key,
      type: 'string',
      value: typeof value === 'string' ? value : JSON.stringify(value),
    };
  });
}

/** The draft as the Management API publish body. `now` fills the timestamp property. */
export function toPublishBody(draft: MessageDraft, now: Date): PublishBody {
  const p = draft.properties;
  const text = (value: string) => (value.trim() ? value.trim() : undefined);
  const properties: MessageProperties = {
    delivery_mode: p.persistent ? 2 : 1,
    content_type: text(p.contentType),
    content_encoding: text(p.contentEncoding),
    priority: p.priority.trim() ? Number(p.priority) : undefined,
    correlation_id: text(p.correlationId),
    reply_to: text(p.replyTo),
    expiration: text(p.expiration),
    message_id: text(p.messageId),
    type: text(p.type),
    app_id: text(p.appId),
    user_id: text(p.userId),
    timestamp: p.timestamp ? Math.floor(now.getTime() / 1000) : undefined,
    headers: draft.headers.length > 0 ? headersFromRows(draft.headers) : undefined,
  };
  return {
    properties: Object.fromEntries(
      Object.entries(properties).filter(([, v]) => v !== undefined),
    ) as MessageProperties,
    routing_key: draft.routingKey,
    payload: draft.payloadFormat === 'base64' ? draft.payload.replace(/\s+/g, '') : draft.payload,
    payload_encoding: draft.payloadFormat === 'base64' ? 'base64' : 'string',
  };
}
