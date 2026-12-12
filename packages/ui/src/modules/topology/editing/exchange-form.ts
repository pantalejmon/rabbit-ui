import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { parseArguments, type ArgumentRow } from './raw-arguments';

const ALTERNATE = 'alternate-exchange';
const DELAYED_TYPE = 'x-delayed-type';
export const DELAYED_EXCHANGE = 'x-delayed-message';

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

export function emptyExchangeForm(): ExchangeFormState {
  return {
    name: '',
    type: 'topic',
    durable: true,
    autoDelete: false,
    internal: false,
    alternate: '',
    delayedType: 'direct',
    raw: [],
  };
}

const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/** The form of an existing exchange. */
export function exchangeFormOf(node: TopologyNode): ExchangeFormState {
  const { [ALTERNATE]: alternate, [DELAYED_TYPE]: delayed, ...rest } = node.arguments;
  return {
    name: node.name,
    type: node.type,
    durable: node.durable,
    autoDelete: node.autoDelete,
    internal: node.internal ?? false,
    alternate: typeof alternate === 'string' ? alternate : '',
    delayedType: typeof delayed === 'string' ? delayed : 'direct',
    raw: Object.entries(rest).map(([key, value]) => ({ key, value: asText(value) })),
  };
}

export function exchangeArgumentsOf(state: ExchangeFormState): Arguments {
  const args = parseArguments(state.raw);
  if (state.alternate) {
    args[ALTERNATE] = state.alternate;
  }
  if (state.type === DELAYED_EXCHANGE) {
    args[DELAYED_TYPE] = state.delayedType;
  }
  return args;
}
