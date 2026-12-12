/** Request body / query that failed schema or domain validation. `details` lists `{ path, message }`. */
export class ValidationError extends Error {
  constructor(readonly details: unknown) {
    super('Invalid request');
  }
}
