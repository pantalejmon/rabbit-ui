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
  const properties = draft.properties;
  if (
    properties.priority.trim() &&
    !(isNonNegativeInteger(properties.priority) && Number(properties.priority) <= MAX_PRIORITY)
  ) {
    issues.push({
      field: 'properties.priority',
      message: `Priority must be a whole number from 0 to ${MAX_PRIORITY}`,
    });
  }
  if (properties.expiration.trim() && !isNonNegativeInteger(properties.expiration)) {
    issues.push({
      field: 'properties.expiration',
      message: 'Expiration is a TTL in milliseconds – a whole number',
    });
  }
  const seen = new Set<string>();
  draft.headers.forEach((header, index) => {
    const field = `headers.${index}`;
    if (!header.key.trim()) {
      issues.push({ field, message: 'Header name is required' });
    } else if (seen.has(header.key)) {
      issues.push({ field, message: `Header "${header.key}" is set twice` });
    }
    seen.add(header.key);
    if (
      header.type === 'number' &&
      (header.value.trim() === '' || !Number.isFinite(Number(header.value)))
    ) {
      issues.push({ field, message: `"${header.key}" is not a number` });
    }
    if (header.type === 'boolean' && header.value !== 'true' && header.value !== 'false') {
      issues.push({ field, message: `"${header.key}" must be true or false` });
    }
  });
  if (draft.payloadFormat === 'json') {
    try {
      JSON.parse(draft.payload);
    } catch (error) {
      issues.push({ field: 'payload', message: `Invalid JSON: ${(error as Error).message}` });
    }
  }
  if (draft.payloadFormat === 'base64' && !isBase64(draft.payload)) {
    issues.push({ field: 'payload', message: 'Payload is not valid base64' });
  }
  return issues;
}

function headerValue(headerRow: HeaderRow): unknown {
  switch (headerRow.type) {
    case 'number':
      return Number(headerRow.value);
    case 'boolean':
      return headerRow.value === 'true';
    case 'string':
      return headerRow.value;
  }
}

/** Typed header rows → header table. Call after `validateDraft` reported nothing. */
export function headersFromRows(rows: readonly HeaderRow[]): Record<string, unknown> {
  return Object.fromEntries(rows.map((row) => [row.key, headerValue(row)]));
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
  const draftProperties = draft.properties;
  const text = (value: string) => (value.trim() ? value.trim() : undefined);
  const properties: MessageProperties = {
    delivery_mode: draftProperties.persistent ? 2 : 1,
    content_type: text(draftProperties.contentType),
    content_encoding: text(draftProperties.contentEncoding),
    priority: draftProperties.priority.trim() ? Number(draftProperties.priority) : undefined,
    correlation_id: text(draftProperties.correlationId),
    reply_to: text(draftProperties.replyTo),
    expiration: text(draftProperties.expiration),
    message_id: text(draftProperties.messageId),
    type: text(draftProperties.type),
    app_id: text(draftProperties.appId),
    user_id: text(draftProperties.userId),
    timestamp: draftProperties.timestamp ? Math.floor(now.getTime() / 1000) : undefined,
    headers: draft.headers.length > 0 ? headersFromRows(draft.headers) : undefined,
  };
  return {
    properties: Object.fromEntries(
      Object.entries(properties).filter(([, fieldValue]) => fieldValue !== undefined),
    ) as MessageProperties,
    routing_key: draft.routingKey,
    payload: draft.payloadFormat === 'base64' ? draft.payload.replace(/\s+/g, '') : draft.payload,
    payload_encoding: draft.payloadFormat === 'base64' ? 'base64' : 'string',
  };
}
