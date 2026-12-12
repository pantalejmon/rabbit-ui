import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, withSecurityHeaders } from '../src/content-security.logic.js';

describe('withSecurityHeaders', () => {
  it('adds the policy and keeps status, headers and body', async () => {
    const original = new Response('{"a":1}', {
      status: 201,
      headers: { 'content-type': 'application/json', etag: 'x' },
    });
    const response = withSecurityHeaders(original);
    expect(response.status).toBe(201);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.get('etag')).toBe('x');
    expect(response.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('{"a":1}');
  });

  it('replaces a policy the server sent', () => {
    const response = withSecurityHeaders(
      new Response(null, { status: 204, headers: { 'content-security-policy': 'default-src *' } }),
    );
    expect(response.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
  });
});

describe('CONTENT_SECURITY_POLICY', () => {
  it('allows no inline or foreign scripts', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self';");
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/script-src[^;]*unsafe/);
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
  });
});
