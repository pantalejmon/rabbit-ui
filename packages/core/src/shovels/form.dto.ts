/** Raw value of a dynamic shovel runtime parameter (`/api/parameters/shovel/{vhost}/{name}`). */
export type ShovelValue = Record<string, unknown>;

export type ShovelProtocol = 'amqp091' | 'amqp10';

export type AckMode = 'on-confirm' | 'on-publish' | 'no-ack';

/** `never`, `queue-length` (messages present when the shovel starts) or a message count. */
export type DeleteAfter = 'never' | 'queue-length' | number;

export interface ShovelEndpointForm {
  protocol: ShovelProtocol;
  /** Several URIs = failover list, tried in random order. */
  uris: string[];
  /** Source: queue | exchange | address. Destination: also `original` (keep exchange & key). */
  target: 'queue' | 'exchange' | 'address' | 'original';
  /** Queue, exchange or AMQP 1.0 address. */
  name: string;
  /** Source: binding key of the temporary queue. Destination: routing key override. */
  routingKey: string;
  /** Use existing queues/exchanges only – do not declare them. */
  predeclared: boolean;
}

export interface ShovelForm {
  name: string;
  /** Vhost the shovel definition lives in (not necessarily the one it reads from). */
  vhost: string;
  src: ShovelEndpointForm & { prefetchCount?: number | undefined; deleteAfter: DeleteAfter };
  dest: ShovelEndpointForm & { addForwardHeaders: boolean; addTimestampHeader: boolean };
  ackMode: AckMode;
  /** Seconds between reconnect attempts. */
  reconnectDelay?: number | undefined;
  /** Keys rabbit-ui does not model – preserved verbatim on save. */
  extra: ShovelValue;
}
