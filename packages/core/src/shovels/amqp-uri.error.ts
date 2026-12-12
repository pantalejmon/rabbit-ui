/** An AMQP URI that cannot be parsed; the message says which part is wrong. */
export class AmqpUriError extends Error {
  override readonly name = 'AmqpUriError';
}
