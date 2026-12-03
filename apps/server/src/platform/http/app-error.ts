/**
 * `upstream`: the broker could not be reached or refused over AMQP.
 * `unauthenticated`: no valid session. `csrf`: a session, but not this page's request.
 */
export type AppErrorCode =
  | 'not_found'
  | 'conflict'
  | 'read_only'
  | 'validation'
  | 'upstream'
  | 'unauthenticated'
  | 'csrf'
  | 'rate_limited';

const STATUS: Record<AppErrorCode, number> = {
  not_found: 404,
  conflict: 409,
  read_only: 403,
  validation: 400,
  upstream: 502,
  unauthenticated: 401,
  csrf: 403,
  rate_limited: 429,
};

/** An error rabbit-ui itself raises (not the broker). Mapped to an `ApiProblem` with the matching status. */
export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
  ) {
    super(message);
  }

  get status(): number {
    return STATUS[this.code];
  }
}
