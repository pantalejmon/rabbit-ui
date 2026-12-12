/**
 * Where the window may go. The UI is served under its own scheme, so its origin – and with it
 * localStorage – stays the same whichever port the embedded server gets (docs/desktop.md).
 */
export const APP_SCHEME = 'rabbit-ui';
const APP_HOST = 'app';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

/** Opened in the system browser or mail client when the UI links to them. */
const EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);

function parse(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined; // not a URL at all: nothing to open
  }
}

/** Whether `url` is a page of the app itself – the only thing the window may show. */
export function isAppUrl(url: string): boolean {
  const parsed = parse(url);
  return parsed?.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST;
}

/** The URL to hand to the operating system, or `undefined` for anything that must not leave. */
export function externalUrl(url: string): string | undefined {
  const parsed = parse(url);
  return parsed && EXTERNAL_PROTOCOLS.has(parsed.protocol) ? parsed.href : undefined;
}

/**
 * The embedded server's URL for a request the window made, `undefined` for any other host.
 * The path is appended as text: resolving it against the origin would let `//host/…` leave it.
 */
export function serverUrl(appUrl: string, serverOrigin: string): string | undefined {
  const parsed = parse(appUrl);
  if (parsed?.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) {
    return undefined;
  }
  return `${serverOrigin}${parsed.pathname}${parsed.search}`;
}
