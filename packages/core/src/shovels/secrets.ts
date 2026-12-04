import { MASK, buildAmqpUri, parseAmqpUri, type AmqpUriParts } from './amqp-uri.js';

export interface KnownCredential {
  host: string;
  port?: number | undefined;
  username: string;
  password: string;
}

function samePlace(
  a: AmqpUriParts,
  b: { host: string; port?: number | undefined; username?: string | undefined },
) {
  const port = (p: AmqpUriParts | typeof b, scheme: string) =>
    p.port ?? (scheme === 'amqps' ? 5671 : 5672);
  return (
    a.host.toLowerCase() === b.host.toLowerCase() &&
    port(a, a.scheme) === port(b, a.scheme) &&
    a.username === b.username
  );
}

/**
 * The UI only ever sees URIs with `***` instead of passwords. When it sends one
 * back, put the real password in again – taken from the previously stored
 * definition (same host, port and user) or from a saved connection. `uriKeys`
 * names the parameter fields that hold URIs (shovels and federation differ).
 *
 * Returns the restored value and the URIs whose password could not be restored.
 */
export function restoreMaskedPasswords<T extends Record<string, unknown>>(
  next: T,
  previous: T | undefined,
  known: readonly KnownCredential[],
  uriKeys: readonly string[],
): { value: T; unresolved: string[] } {
  const prevUris = uriKeys
    .map((key) => previous?.[key])
    .flatMap((u) => (Array.isArray(u) ? u : u === undefined ? [] : [u]))
    .map(String)
    .flatMap((u) => {
      try {
        return [parseAmqpUri(u)];
      } catch {
        return [];
      }
    });
  const unresolved: string[] = [];
  const fix = (uri: string): string => {
    let p: AmqpUriParts;
    try {
      p = parseAmqpUri(uri);
    } catch {
      return uri;
    }
    if (p.password !== MASK) {
      return uri;
    }
    const fromPrev = prevUris.find((q) => q.password !== undefined && samePlace(p, q));
    const fromKnown = known.find((k) => samePlace(p, k));
    const password = fromPrev?.password ?? fromKnown?.password;
    if (password === undefined) {
      unresolved.push(uri);
      return uri;
    }
    return buildAmqpUri({ ...p, password });
  };
  const value: Record<string, unknown> = { ...next };
  for (const key of uriKeys) {
    const u = next[key];
    if (typeof u === 'string') {
      value[key] = fix(u);
    } else if (Array.isArray(u)) {
      value[key] = u.map((x) => fix(String(x)));
    }
  }
  return { value: value as T, unresolved };
}
