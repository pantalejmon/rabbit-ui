import type { FastifyRequest } from 'fastify';
import { AppError } from './app.error.js';

/** `Sec-Fetch-Site` values browsers send for requests started by another site. */
const FOREIGN_SITES = new Set(['cross-site', 'same-site']);

/**
 * For writes that must be a GET (EventSource cannot POST): refuses requests another web page
 * started in the user's browser. JSON POSTs are protected by the CORS preflight instead.
 * Clients that are not browsers send no `Sec-Fetch-Site` and pass.
 */
export function assertNotCrossSite(req: FastifyRequest): void {
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && FOREIGN_SITES.has(site)) {
    throw new AppError('read_only', 'Refused: this request was started by another web site.');
  }
}
