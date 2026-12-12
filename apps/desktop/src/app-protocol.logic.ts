import { net, protocol, type BrowserWindow, type Session } from 'electron';
import { withSecurityHeaders } from './content-security.logic.js';
import type { EmbeddedServer } from './embedded.server.js';
import { APP_SCHEME, serverUrl } from './navigation.logic.js';
import { uiDrawsWindowControls, windowControlsRequest } from './window-controls.logic.js';
import type { WindowCommand, WindowControlsState } from './window-controls.dto.js';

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
export function serveAppScheme(
  session: Session,
  server: EmbeddedServer,
  mainWindow: () => BrowserWindow | undefined,
): void {
  session.protocol.handle(APP_SCHEME, async (request) => {
    const windowRequest = windowControlsRequest(new URL(request.url).pathname, request.method);
    if (windowRequest) {
      return withSecurityHeaders(answerWindowRequest(windowRequest, mainWindow()));
    }
    const target = serverUrl(request.url, server.origin);
    if (!target) {
      return new Response('Not found', { status: 404 });
    }
    const headers = new Headers(request.headers);
    // net.fetch would treat a forwarded Origin as a cross-origin request and send a CORS
    // preflight the server does not answer; to the server every request is the window's own.
    headers.delete('origin');
    headers.set('authorization', `Bearer ${server.token}`);
    // the server is local: compression gains nothing, and a body net.fetch already decoded must
    // not reach the window still labelled as compressed
    headers.delete('accept-encoding');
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

/** The window buttons the UI draws itself (window-controls.ts). */
function answerWindowRequest(
  request: NonNullable<ReturnType<typeof windowControlsRequest>>,
  window: BrowserWindow | undefined,
): Response {
  if (request.kind === 'invalid' || !window) {
    return new Response('Not found', { status: 404 });
  }
  if (request.kind === 'state') {
    const state: WindowControlsState = {
      controls: uiDrawsWindowControls(process.platform),
      maximized: window.isMaximized(),
    };
    return Response.json(state, { headers: { 'cache-control': 'no-store' } });
  }
  perform(window, request.command);
  return new Response(null, { status: 204 });
}

function perform(window: BrowserWindow, command: WindowCommand): void {
  switch (command) {
    case 'minimize':
      window.minimize();
      return;
    case 'toggle-maximize':
      if (window.isMaximized()) {
        window.unmaximize();
      } else {
        window.maximize();
      }
      return;
    case 'close':
      window.close();
      return;
  }
}
