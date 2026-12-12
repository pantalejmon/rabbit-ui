/**
 * `upstream`: the broker could not be reached or refused over AMQP.
 * `unauthenticated`: no valid session. `csrf`: a session, but not this page's request.
 * `access_denied`: the user's rabbit-ui role does not allow it (docs/configuration.md#access-control).
 */
export type AppErrorCode =
  | 'not_found'
  | 'conflict'
  | 'read_only'
  | 'validation'
  | 'upstream'
  | 'unauthenticated'
  | 'csrf'
  | 'access_denied'
  | 'rate_limited';
