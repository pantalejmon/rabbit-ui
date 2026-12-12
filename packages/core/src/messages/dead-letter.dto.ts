/** Why RabbitMQ dead-lettered a message (`reason` in `x-death`). */
export type DeathReason = 'rejected' | 'expired' | 'maxlen' | 'delivery_limit';

/** One entry of the `x-death` header: a queue the message died in, aggregated by queue and reason. */
export interface DeathRecord {
  queue: string;
  reason: DeathReason | string;
  /** How many times the message died in this queue for this reason. */
  count: number;
  /** Exchange and routing keys the message was originally published with. */
  exchange: string;
  routingKeys: string[];
  /** Seconds since the epoch of the most recent death. */
  time?: number;
}
