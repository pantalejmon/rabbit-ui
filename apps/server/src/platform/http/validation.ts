import type { z } from 'zod';

/** Request body / query that failed schema or domain validation. `details` lists `{ path, message }`. */
export class ValidationError extends Error {
  constructor(readonly details: unknown) {
    super('Invalid request');
  }
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ValidationError(
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}
