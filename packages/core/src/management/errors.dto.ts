/**
 * Error categories a caller can act on. They are deliberately coarse: the UI
 * maps each one to a single explanation and a suggested fix.
 */
export type ManagementErrorKind =
  /** Wrong credentials or expired token. */
  | 'unauthorized'
  /** Authenticated, but the user lacks a tag or vhost permission. */
  | 'forbidden'
  | 'not_found'
  | 'bad_request'
  /** The broker refused the operation because of its current state (e.g. queue in use). */
  | 'conflict'
  | 'server'
  | 'timeout'
  /** DNS, connection refused, reset… – the broker could not be reached. */
  | 'network'
  | 'tls'
  /** The response was not what a Management API returns (wrong URL, proxy page…). */
  | 'invalid_response';

export interface ManagementErrorInit {
  kind: ManagementErrorKind;
  message: string;
  status?: number | undefined;
  /** `error` field of the broker's JSON error body. */
  brokerError?: string | undefined;
  /** `reason` field of the broker's JSON error body. */
  brokerReason?: string | undefined;
  method?: string | undefined;
  path?: string | undefined;
  cause?: unknown;
}

/** What a `ManagementApiError` serializes to – logs and API problems carry these fields only. */
export interface ManagementErrorJson {
  kind: ManagementErrorKind;
  message: string;
  status: number | undefined;
  brokerError: string | undefined;
  brokerReason: string | undefined;
}
