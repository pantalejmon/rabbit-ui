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
