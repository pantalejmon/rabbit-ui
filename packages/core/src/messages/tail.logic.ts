import type { TailBinding } from './tail.dto.js';

/** Binding key that matches every message on a topic exchange. */
const TAIL_MATCH_ALL = '#';

/**
 * How a tail queue is bound to an exchange of the given type, or why it cannot be.
 * Only topic, fanout and headers exchanges can show *every* message; a direct
 * exchange only shows one routing key at a time.
 */
export function tailBinding(
  exchange: string,
  exchangeType: string,
  pattern: string,
): TailBinding | { error: string } {
  if (exchange === '') {
    return {
      error: 'The default exchange cannot be bound to. Pick the exchange the publishers use.',
    };
  }
  switch (exchangeType) {
    case 'fanout':
      return { routingKey: '', arguments: {} };
    case 'headers':
      return { routingKey: '', arguments: { 'x-match': 'all' } };
    case 'topic':
      return { routingKey: pattern || TAIL_MATCH_ALL, arguments: {} };
    case 'direct':
      return pattern
        ? { routingKey: pattern, arguments: {} }
        : { error: 'A direct exchange routes by exact key. Enter the routing key to watch.' };
    default:
      return pattern
        ? { routingKey: pattern, arguments: {} }
        : { error: `Enter the binding key a "${exchangeType}" exchange expects.` };
  }
}

/** What the routing-key field means for the exchange type – shown under it. */
export function tailPatternHint(exchangeType: string): string {
  switch (exchangeType) {
    case 'fanout':
      return 'Fanout exchanges ignore the key: every message is shown.';
    case 'headers':
      return 'Headers exchanges ignore the key: every message is shown.';
    case 'topic':
      return 'Topic pattern: * matches one word, # any number. Empty means #, every message.';
    case 'direct':
      return 'Exact routing key. A direct exchange cannot show all its messages at once.';
    default:
      return 'Binding key, as this exchange type interprets it.';
  }
}
