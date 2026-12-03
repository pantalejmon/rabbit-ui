import type { FastifyBaseLogger, FastifyReply } from 'fastify';
import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem';
import { AppError } from './app-error.js';
import { ValidationError } from './validation.js';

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
    if (e.status !== undefined) {
      body.upstreamStatus = e.status;
    }
    if (e.brokerReason !== undefined) {
      body.brokerReason = e.brokerReason;
    }
    return { status, body };
  }
  if (e instanceof AppError) {
    return { status: e.status, body: { error: e.code, message: e.message } };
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

/** Fastify error handler: every error leaves as an `ApiProblem`; only unexpected ones are logged. */
export function sendError(reply: FastifyReply, e: unknown, log: FastifyBaseLogger) {
  const { status, body } = toProblem(e);
  if (status >= 500 && body.error === 'internal') {
    log.error({ err: e }, 'unhandled error');
  }
  return reply.code(status).send(body);
}
