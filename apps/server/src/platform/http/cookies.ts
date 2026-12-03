import type { FastifyReply, FastifyRequest } from 'fastify';

/** The value of cookie `name`, or `undefined`. Values are not decoded: rabbit-ui sets URL-safe ones. */
export function readCookie(req: FastifyRequest, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

export interface CookieOptions {
  secure: boolean;
  /** Omitted: a browser-session cookie. 0 deletes it. */
  maxAgeSeconds?: number;
}

/** Sets an HttpOnly, SameSite=Lax cookie on `/`. Lax lets an identity provider redirect back. */
export function setCookie(
  reply: FastifyReply,
  name: string,
  value: string,
  options: CookieOptions,
): void {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (options.secure) {
    parts.push('Secure');
  }
  if (options.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${options.maxAgeSeconds}`);
  }
  reply.header('set-cookie', parts.join('; ')); // Fastify appends, never replaces, Set-Cookie
}
