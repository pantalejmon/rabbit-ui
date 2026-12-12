import type { ArgumentRow } from './raw-arguments.dto';

/** What the exchange form edits; the alternate exchange and delayed type have fields. */
export interface ExchangeFormState {
  name: string;
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  alternate: string;
  delayedType: string;
  raw: ArgumentRow[];
}
