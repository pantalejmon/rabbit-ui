/** Removes the password from an amqp(s):// URL. */
export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return url.replace(/:\/\/([^:@/]+):[^@/]+@/, '://$1:***@');
  }
}

/** Puts the connection's credentials into the AMQP URL when it has none. */
export function amqpUrlWithCredentials(
  amqpUrl: string,
  username?: string,
  password?: string,
): string {
  const url = new URL(amqpUrl);
  if (!url.username && username) {
    // The URL setters percent-encode reserved characters themselves.
    url.username = username;
    url.password = password ?? '';
  }
  return url.toString();
}

/** The AMQP URL pointed at another vhost (the path of an AMQP URL is the vhost). */
export function amqpUrlForVhost(amqpUrl: string, vhost: string): string {
  const url = new URL(amqpUrl);
  url.pathname = `/${encodeURIComponent(vhost)}`;
  return url.toString();
}

/** The URL without user name and password – for an export file. */
export function withoutCredentials(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.username = '';
    parsed.password = '';
    return parsed.toString();
  } catch {
    return url.replace(/:\/\/[^@/]*@/, '://');
  }
}
