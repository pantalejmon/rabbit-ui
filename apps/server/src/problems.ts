import { isManagementApiError, type ApiProblem } from '@rabbit-ui/core';
import type { z } from 'zod';
import { RegistryError } from './connections.js';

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

export function toProblem(e: unknown): { status: number; body: ApiProblem } {
  if (isManagementApiError(e)) {
    const status =
      e.kind === 'not_found'
        ? 404
        : e.kind === 'bad_request'
          ? 400
          : e.kind === 'conflict'
            ? 409
            : 502;
    const body: ApiProblem = { error: e.kind, message: e.message };
    if (e.status !== undefined) body.upstreamStatus = e.status;
    if (e.brokerReason !== undefined) body.brokerReason = e.brokerReason;
    return { status, body };
  }
  if (e instanceof RegistryError) {
    const status = { not_found: 404, conflict: 409, read_only: 403, validation: 400 }[e.code];
    return { status, body: { error: e.code, message: e.message } };
  }
  if (e instanceof ValidationError) {
    return { status: 400, body: { error: 'validation', message: e.message, details: e.details } };
  }
  const fastifyStatus = (e as { statusCode?: number }).statusCode;
  if (fastifyStatus && fastifyStatus < 500) {
    return { status: fastifyStatus, body: { error: 'validation', message: (e as Error).message } };
  }
  return { status: 500, body: { error: 'internal', message: 'Internal server error' } };
}
