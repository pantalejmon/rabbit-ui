export type MoveDestination =
  | { kind: 'queue'; queue: string }
  /** Empty routing key = keep each message's own routing key. */
  | { kind: 'exchange'; exchange: string; routingKey: string };
