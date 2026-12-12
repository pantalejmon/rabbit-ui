export interface SimulationInput {
  exchangeId: string;
  routingKey: string;
  /** `key=value` per line. */
  headers: string;
  /** CC / BCC routing keys separated by commas or spaces. */
  cc: string;
}
