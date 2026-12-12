/** A failed Kubernetes API call, with the HTTP status (0 when the server was not reached). */
export class KubeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
