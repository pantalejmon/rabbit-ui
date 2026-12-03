const UUID_BYTES = 16;
const VERSION_BYTE = 6;
const VARIANT_BYTE = 8;

/**
 * A random (v4) UUID. `crypto.randomUUID` exists only in secure contexts, and
 * rabbit-ui may be served over plain HTTP inside a cluster – so build it from
 * `getRandomValues`, which works everywhere.
 */
export function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function' && window.isSecureContext) {
    return crypto.randomUUID();
  }
  const b = crypto.getRandomValues(new Uint8Array(UUID_BYTES));
  b[VERSION_BYTE] = (b[VERSION_BYTE]! & 0x0f) | 0x40;
  b[VARIANT_BYTE] = (b[VARIANT_BYTE]! & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
