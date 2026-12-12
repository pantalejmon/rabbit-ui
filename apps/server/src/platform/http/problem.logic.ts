import type { FastifyBaseLogger, FastifyReply } from 'fastify';
import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import { AppError } from './app.error.js';
import { ValidationError } from './validation.error.js';

export function toProblem(error: unknown): { status: number; body: ApiProblem } {
  if (isManagementApiError(error)) {
    const status =
      error.kind === 'not_found'
        ? 404
        : error.kind === 'bad_request'
          ? 400
          : error.kind === 'conflict'
            ? 409
            : 502;
    const body: ApiProblem = { error: error.kind, message: error.message };
    if (error.status !== undefined) {
      body.upstreamStatus = error.status;
    }
    if (error.brokerReason !== undefined) {
      body.brokerReason = error.brokerReason;
    }
    return { status, body };
  }
  if (error instanceof AppError) {
    return { status: error.status, body: { error: error.code, message: error.message } };
  }
  if (error instanceof ValidationError) {
    return {
      status: 400,
      body: { error: 'validation', message: error.message, details: error.details },
    };
  }
  const fastifyStatus = (error as { statusCode?: number }).statusCode;
  if (fastifyStatus && fastifyStatus < 500) {
    return {
      status: fastifyStatus,
      body: { error: 'validation', message: (error as Error).message },
    };
  }
  return { status: 500, body: { error: 'internal', message: 'Internal server error' } };
}

/** Fastify error handler: every error leaves as an `ApiProblem`; only unexpected ones are logged. */
export function sendError(
  reply: FastifyReply,
  error: unknown,
  log: FastifyBaseLogger,
): FastifyReply {
  const { status, body } = toProblem(error);
  if (status >= 500 && body.error === 'internal') {
    log.error({ err: error }, 'unhandled error');
  }
  return reply.code(status).send(body);
}
