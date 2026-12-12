/** Turns amqplib / socket errors into a message and a hint. */
export function classifyConnectError(
  err: Error & { code?: string },
  target: string,
  vhost: string | undefined,
): { message: string; hint?: string; tlsTrust?: boolean } {
  const message = err.message ?? '';
  const code = err.code ?? '';
  if (/ACCESS_REFUSED|403|Login was refused|PLAIN login refused/i.test(message)) {
    return {
      message: `Authentication failed at ${target}`,
      hint: 'Wrong user name or password in the URI.',
    };
  }
  // amqplib reports a refused vhost (530 NOT_ALLOWED) only as an unexpected close during open.
  if (
    /NOT_ALLOWED|530|vhost .* not found|access to vhost|Expected ConnectionOpenOk; got <ConnectionClose/i.test(
      message,
    )
  ) {
    return {
      message: `Vhost "${vhost ?? '/'}" does not exist on ${target} or the user has no access`,
      hint:
        vhost === ''
          ? 'The URI ends with "/" – that is an empty vhost name. Use %2F for the default vhost.'
          : 'The default vhost is written as %2F.',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || /getaddrinfo/i.test(message)) {
    return {
      message: `Host of ${target} cannot be resolved from the rabbit-ui server`,
      hint: 'If the broker node can resolve it (e.g. a cluster-internal name), the shovel may still work.',
    };
  }
  if (code === 'ECONNREFUSED') {
    return {
      message: `Connection refused by ${target}`,
      hint: 'Nothing listens on that port. AMQP is 5672, AMQPS 5671.',
    };
  }
  if (code === 'ETIMEDOUT' || /timeout/i.test(message)) {
    return {
      message: `Timed out connecting to ${target}`,
      hint: 'Firewall or network policy – or the host is not reachable from rabbit-ui.',
    };
  }
  if (/self[- ]signed|unable to verify|certificate|CERT_/i.test(message) || /CERT/.test(code)) {
    return { message: `TLS certificate not trusted: ${message}`, tlsTrust: true };
  }
  if (/wrong version number|EPROTO|handshake|ssl/i.test(message)) {
    return {
      message: `TLS handshake failed with ${target}`,
      hint: 'amqps:// on a plain AMQP port (or the reverse)?',
    };
  }
  if (/socket closed|ECONNRESET|Unexpected close/i.test(message)) {
    return {
      message: `Connection to ${target} was closed during the handshake`,
      hint: 'Often a TLS/plain mismatch or a proxy that rejects AMQP.',
    };
  }
  return { message: `Cannot connect to ${target}: ${message || code}` };
}
