import type { ManagementErrorKind } from './errors.dto.js';
import { ManagementApiError } from './management-api.error.js';

export function isManagementApiError(error: unknown): error is ManagementApiError {
  return error instanceof ManagementApiError;
}

/**
 * RabbitMQ answers 401 both for bad credentials and for a valid user missing a
 * tag ("Not monitor user", "Not administrator user") or vhost access ("User not
 * authorised to access object"). Only the reason tells them apart.
 */
const FORBIDDEN_REASON = /^not \w+ user$|not authori[sz]ed to access|access.?refused|no access/i;

export function classifyHttpError(
  status: number,
  body: { error?: string; reason?: string } | undefined,
): { kind: ManagementErrorKind; message: string } {
  const reason = body?.reason?.trim();
  const err = body?.error?.trim();

  if (status === 401 || status === 403) {
    if (status === 403 || (reason && FORBIDDEN_REASON.test(reason))) {
      return {
        kind: 'forbidden',
        message: reason
          ? `Permission denied: ${reason}`
          : 'Permission denied – the user lacks a required tag or vhost permission',
      };
    }
    return { kind: 'unauthorized', message: 'Authentication failed – check username and password' };
  }
  if (status === 404) {
    return { kind: 'not_found', message: reason || 'Object not found' };
  }
  if (status === 400) {
    return { kind: 'bad_request', message: reason || err || 'Bad request' };
  }
  if (status === 405 || status === 406 || status === 409 || status === 412) {
    return { kind: 'conflict', message: reason || err || `Request rejected (${status})` };
  }
  if (status >= 500) {
    return { kind: 'server', message: reason || err || `Broker returned HTTP ${status}` };
  }
  return { kind: 'invalid_response', message: reason || err || `Unexpected HTTP ${status}` };
}

const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'EPROTO',
]);

/** Walks `cause` chains (undici wraps socket errors) to find a Node error code. */
export function findErrorCode(error: unknown, depth = 0): string | undefined {
  if (!error || typeof error !== 'object' || depth > 5) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') {
    return code;
  }
  return findErrorCode((error as { cause?: unknown }).cause, depth + 1);
}

/** Maps a thrown fetch error (no HTTP response) to a typed error. */
export function classifyTransportError(
  error: unknown,
  ctx: { method: string; path: string; baseUrl: string },
): ManagementApiError {
  const code = findErrorCode(error);
  const base = { method: ctx.method, path: ctx.path, cause: error };
  if (TLS_CODES.has(code ?? '') || /certificate|ssl|tls/i.test(String(code ?? ''))) {
    return new ManagementApiError({
      ...base,
      kind: 'tls',
      message: `TLS error (${code}) talking to ${ctx.baseUrl}`,
    });
  }
  const host = safeHost(ctx.baseUrl);
  const messages: Record<string, string> = {
    ECONNREFUSED: `Connection refused by ${host} – is the management plugin listening on that port?`,
    ENOTFOUND: `Host ${host} not found (DNS)`,
    EAI_AGAIN: `DNS lookup for ${host} failed temporarily`,
    ECONNRESET: `Connection to ${host} was reset`,
    EHOSTUNREACH: `Host ${host} is unreachable`,
    ENETUNREACH: `Network unreachable while connecting to ${host}`,
    UND_ERR_CONNECT_TIMEOUT: `Timed out connecting to ${host}`,
  };
  if (code === 'UND_ERR_CONNECT_TIMEOUT') {
    return new ManagementApiError({ ...base, kind: 'timeout', message: messages[code]! });
  }
  return new ManagementApiError({
    ...base,
    kind: 'network',
    message: (code && messages[code]) || `Cannot reach ${host}${code ? ` (${code})` : ''}`,
  });
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
