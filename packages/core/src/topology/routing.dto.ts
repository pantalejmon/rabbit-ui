export type HeaderValue = string | number | boolean | null;

export interface RouteRequest {
  /** Node id of the exchange the message is published to. */
  exchangeId: string;
  routingKey: string;
  headers?: Record<string, HeaderValue>;
  /** `CC` / `BCC` sender-selected distribution keys. */
  cc?: string[];
  bcc?: string[];
}

export interface RouteStep {
  nodeId: string;
  message: string;
  tone: 'info' | 'ok' | 'warn' | 'err';
  /** The bindings an exchange matched: what each was bound with and where it leads. */
  matches?: Array<{ binding: string; destination: string }>;
}

export interface RouteResult {
  /** Queue node ids that receive a copy. */
  queues: string[];
  /** Edges the message travels along. */
  edgeIds: string[];
  /** Exchanges visited. */
  exchanges: string[];
  steps: RouteStep[];
  unroutable: boolean;
  /** Exchanges whose type cannot be simulated – the result is incomplete. */
  uncertain: string[];
}
