/** Removes the password from an amqp(s):// URL. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.password) {
      u.password = '***';
    }
    return u.toString();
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
  const u = new URL(amqpUrl);
  if (!u.username && username) {
    // The URL setters percent-encode reserved characters themselves.
    u.username = username;
    u.password = password ?? '';
  }
  return u.toString();
}

/** The AMQP URL pointed at another vhost (the path of an AMQP URL is the vhost). */
export function amqpUrlForVhost(amqpUrl: string, vhost: string): string {
  const u = new URL(amqpUrl);
  u.pathname = `/${encodeURIComponent(vhost)}`;
  return u.toString();
}

/** The URL without user name and password – for an export file. */
export function withoutCredentials(url: string): string {
  try {
    const u = new URL(url);
    u.username = '';
    u.password = '';
    return u.toString();
  } catch {
    return url.replace(/:\/\/[^@/]*@/, '://');
  }
}
