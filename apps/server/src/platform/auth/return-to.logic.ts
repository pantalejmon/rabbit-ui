import { MAX_RETURN_TO_LENGTH } from './oidc.login.js';

/** Only a path on this server – never another site (an open redirect) or `//host`. */
export function safeReturnTo(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_RETURN_TO_LENGTH ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }
  return value;
}
