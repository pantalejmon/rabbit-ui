import type { z } from 'zod';

/** Request body / query that failed schema or domain validation. `details` lists `{ path, message }`. */
export class ValidationError extends Error {
  constructor(readonly details: unknown) {
    super('Invalid request');
  }
}

export function parse<TValue>(schema: z.ZodType<TValue>, value: unknown): TValue {
  const parseResult = schema.safeParse(value);
  if (!parseResult.success) {
    throw new ValidationError(
      parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return parseResult.data;
}
