import type {
  ManagementErrorInit,
  ManagementErrorJson,
  ManagementErrorKind,
} from './errors.dto.js';

/** A failed Management API call, classified (`kind`) with the broker's own error and reason. */
export class ManagementApiError extends Error {
  override readonly name = 'ManagementApiError';
  readonly kind: ManagementErrorKind;
  readonly status: number | undefined;
  readonly brokerError: string | undefined;
  readonly brokerReason: string | undefined;
  readonly method: string | undefined;
  readonly path: string | undefined;

  constructor(init: ManagementErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.kind = init.kind;
    this.status = init.status;
    this.brokerError = init.brokerError;
    this.brokerReason = init.brokerReason;
    this.method = init.method;
    this.path = init.path;
  }

  /** Whether retrying the same request may succeed. */
  get retryable(): boolean {
    return this.kind === 'timeout' || this.kind === 'network' || this.kind === 'server';
  }

  toJSON(): ManagementErrorJson {
    return {
      kind: this.kind,
      message: this.message,
      status: this.status,
      brokerError: this.brokerError,
      brokerReason: this.brokerReason,
    };
  }
}
