import { net, protocol, type Session } from 'electron';
import { withSecurityHeaders } from './content-security.js';
import type { EmbeddedServer } from './embedded-server.js';
import { APP_SCHEME, serverUrl } from './navigation.js';

/** Must run before the app is ready: the scheme behaves like https (storage, fetch, streams). */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
    },
  ]);
}

/**
 * Answers the window's `rabbit-ui://app/…` requests from the embedded server, adding the token
 * on the way: the page never sees it, so nothing in the page can leak it.
 */
export function serveAppScheme(session: Session, server: EmbeddedServer): void {
  session.protocol.handle(APP_SCHEME, async (request) => {
    const target = serverUrl(request.url, server.origin);
    if (!target) {
      return new Response('Not found', { status: 404 });
    }
    const headers = new Headers(request.headers);
    // net.fetch would treat a forwarded Origin as a cross-origin request and send a CORS
    // preflight the server does not answer; to the server every request is the window's own.
    headers.delete('origin');
    headers.set('authorization', `Bearer ${server.token}`);
    const response = await net.fetch(target, {
      method: request.method,
      headers,
      body: request.body,
      // a streamed request body (uploads) needs this in fetch
      duplex: 'half',
      bypassCustomProtocolHandlers: true,
    } as RequestInit);
    return withSecurityHeaders(response);
  });
}
