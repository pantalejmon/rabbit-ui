import type { ManagementErrorKind } from '../management/errors.dto.js';

/** Error body for every non-2xx response of the rabbit-ui server. */
export interface ApiProblem {
  error:
    | ManagementErrorKind
    | 'validation'
    | 'read_only'
    | 'conflict'
    | 'not_found'
    | 'upstream'
    | 'unauthenticated'
    | 'csrf'
    | 'access_denied'
    | 'rate_limited'
    | 'internal';
  message: string;
  /** HTTP status the broker answered with, when the error came from the broker. */
  upstreamStatus?: number;
  brokerReason?: string;
  details?: unknown;
}
