import type { z } from 'zod';
import { ValidationError } from './validation.error.js';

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
