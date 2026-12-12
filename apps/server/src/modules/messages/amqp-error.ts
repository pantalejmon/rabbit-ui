import { AppError } from '../../platform/http/app-error.js';

/** Network errors that mean "the AMQP port could not be reached". */
const UNREACHABLE = /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET|timeout/i;

/**
 * Turns an amqplib failure into a message the user can act on. amqplib messages never
 * contain the URL's password, but they do contain the broker's own reason, which we keep.
 */
export function amqpError(error: unknown, action: string): AppError {
  const message = error instanceof Error ? error.message : String(error);
  if (/ACCESS[-_]REFUSED|\b403\b/.test(message)) {
    return new AppError(
      'upstream',
      `The broker refused to let the AMQP user ${action}: ${message}. It needs read permission on the queue or exchange (and configure/write on server-named queues for a tail).`,
    );
  }
  if (/NOT[-_]FOUND|\b404\b/.test(message)) {
    return new AppError('not_found', `Cannot ${action}: ${message}`);
  }
  if (UNREACHABLE.test(message)) {
    return new AppError(
      'upstream',
      `Cannot ${action}: the AMQP port is not reachable from the rabbit-ui server (${message}). Check the connection's AMQP URL.`,
    );
  }
  return new AppError('upstream', `Cannot ${action}: ${message}`);
}
