/**
 * Encodes one path segment for the Management API.
 *
 * `encodeURIComponent` already turns the default vhost `/` into `%2F`, but it
 * leaves `.` alone – a queue literally named `..` would otherwise be resolved
 * as a parent directory by URL normalisation.
 */
export function encodeSegment(value: string): string {
  if (value === '.' || value === '..') {
    return value.replace(/\./g, '%2E');
  }
  return encodeURIComponent(value);
}

/**
 * Tagged template that encodes every interpolated value as a path segment:
 * `apiPath\`/queues/${vhost}/${name}\`` → `/queues/%2F/my%20queue`.
 */
export function apiPath(strings: TemplateStringsArray, ...values: string[]): string {
  return strings.reduce(
    (acc, part, index) => acc + part + (index < values.length ? encodeSegment(values[index]!) : ''),
    '',
  );
}

/** Builds a query string, skipping undefined values. Arrays are comma-joined. */
export function queryString(
  params: Record<string, string | number | boolean | readonly string[] | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) {
      continue;
    }
    search.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** Normalises a user-entered management URL to `scheme://host:port[/prefix]/api`. */
export function normaliseManagementUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withScheme);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Management URL must use http or https, got ${url.protocol.replace(':', '')}`);
  }
  // Management UI is often served behind a path prefix (management.path_prefix).
  let path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith('/api')) {
    path += '/api';
  }
  return `${url.protocol}//${url.host}${path}`;
}
