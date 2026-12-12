import { describe, expect, it } from 'vitest';
import { classifyHttpError, classifyTransportError } from '../src/management/errors.logic.js';

describe('classifyHttpError', () => {
  it('treats a login failure as unauthorized', () =>
    expect(classifyHttpError(401, { error: 'not_authorized', reason: 'Not_Authorized' }).kind).toBe(
      'unauthorized',
    ));

  // Real responses captured from RabbitMQ 4.x: a missing tag is a 401 too.
  it.each(['Not monitor user', 'Not administrator user', 'User not authorised to access object'])(
    '401 "%s" is forbidden, not a bad password',
    (reason) =>
      expect(classifyHttpError(401, { error: 'not_authorised', reason }).kind).toBe('forbidden'),
  );

  it('maps the rest', () => {
    expect(classifyHttpError(403, undefined).kind).toBe('forbidden');
    expect(classifyHttpError(404, { error: 'not_found', reason: 'Not Found' }).kind).toBe(
      'not_found',
    );
    expect(classifyHttpError(400, { error: 'bad_request', reason: 'x' }).message).toBe('x');
    expect(classifyHttpError(503, undefined).kind).toBe('server');
  });
});

describe('classifyTransportError', () => {
  const ctx = { method: 'GET', path: '/overview', baseUrl: 'http://mq:15672/api' };
  const wrapped = (code: string) => new TypeError('fetch failed', { cause: { code } });

  it('finds codes in nested causes', () => {
    const error = classifyTransportError(wrapped('ECONNREFUSED'), ctx);
    expect(error.kind).toBe('network');
    expect(error.message).toContain('mq:15672');
  });
  it('detects TLS problems', () =>
    expect(classifyTransportError(wrapped('SELF_SIGNED_CERT_IN_CHAIN'), ctx).kind).toBe('tls'));
  it('detects connect timeouts', () =>
    expect(classifyTransportError(wrapped('UND_ERR_CONNECT_TIMEOUT'), ctx).kind).toBe('timeout'));
});
