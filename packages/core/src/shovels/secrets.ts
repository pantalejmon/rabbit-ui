import { MASK, buildAmqpUri, parseAmqpUri, type AmqpUriParts } from './amqp-uri.js';

export interface KnownCredential {
  host: string;
  port?: number | undefined;
  username: string;
  password: string;
}

function samePlace(
  uri: AmqpUriParts,
  known: { host: string; port?: number | undefined; username?: string | undefined },
) {
  const port = (place: AmqpUriParts | typeof known, scheme: string) =>
    place.port ?? (scheme === 'amqps' ? 5671 : 5672);
  return (
    uri.host.toLowerCase() === known.host.toLowerCase() &&
    port(uri, uri.scheme) === port(known, uri.scheme) &&
    uri.username === known.username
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
export function restoreMaskedPasswords<TValue extends Record<string, unknown>>(
  next: TValue,
  previous: TValue | undefined,
  known: readonly KnownCredential[],
  uriKeys: readonly string[],
): { value: TValue; unresolved: string[] } {
  const prevUris = uriKeys
    .map((key) => previous?.[key])
    .flatMap((uriKey) => (Array.isArray(uriKey) ? uriKey : uriKey === undefined ? [] : [uriKey]))
    .map(String)
    .flatMap((uriKey) => {
      try {
        return [parseAmqpUri(uriKey)];
      } catch {
        return [];
      }
    });
  const unresolved: string[] = [];
  const fix = (uri: string): string => {
    let amqpUriParts: AmqpUriParts;
    try {
      amqpUriParts = parseAmqpUri(uri);
    } catch {
      return uri;
    }
    if (amqpUriParts.password !== MASK) {
      return uri;
    }
    const fromPrev = prevUris.find(
      (uri) => uri.password !== undefined && samePlace(amqpUriParts, uri),
    );
    const fromKnown = known.find((knownCredential) => samePlace(amqpUriParts, knownCredential));
    const password = fromPrev?.password ?? fromKnown?.password;
    if (password === undefined) {
      unresolved.push(uri);
      return uri;
    }
    return buildAmqpUri({ ...amqpUriParts, password });
  };
  const value: Record<string, unknown> = { ...next };
  for (const key of uriKeys) {
    const uri = next[key];
    if (typeof uri === 'string') {
      value[key] = fix(uri);
    } else if (Array.isArray(uri)) {
      value[key] = uri.map((item) => fix(String(item)));
    }
  }
  return { value: value as TValue, unresolved };
}
