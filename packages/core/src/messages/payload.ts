import type { PayloadEncoding } from '../management/resources.js';

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const BASE64_BLOCK = 4;
const HEX_ROW_BYTES = 16;
const PRINTABLE_FIRST = 0x20;
const PRINTABLE_LAST = 0x7e;

/** Standard base64 (whitespace ignored), the alphabet RabbitMQ uses for binary payloads. */
export function isBase64(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  return compact.length % BASE64_BLOCK === 0 && BASE64.test(compact);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\s+/g, ''));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** A payload in every form the viewer can show. */
export interface PayloadViews {
  bytes: Uint8Array;
  /** Present when the bytes are valid UTF-8. */
  text?: string;
  /** Present when the text parses as JSON: pretty-printed. */
  json?: string;
}

export function payloadViews(payload: string, encoding: PayloadEncoding): PayloadViews {
  const bytes = encoding === 'base64' ? base64ToBytes(payload) : new TextEncoder().encode(payload);
  let text: string | undefined;
  try {
    text =
      encoding === 'string' ? payload : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // not UTF-8 – binary payload, shown as hex and base64 only
    text = undefined;
  }
  let json: string | undefined;
  if (text !== undefined && /^\s*[[{"\d-tfn]/.test(text)) {
    try {
      json = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      // looks like JSON but is not – the text view shows it as it is
      json = undefined;
    }
  }
  return {
    bytes,
    ...(text !== undefined ? { text } : {}),
    ...(json !== undefined ? { json } : {}),
  };
}

/** Classic hex dump: offset, 16 bytes in hex, printable ASCII. */
export function hexDump(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += HEX_ROW_BYTES) {
    const row = bytes.subarray(offset, offset + HEX_ROW_BYTES);
    const hex = Array.from(row, (byte) => byte.toString(16).padStart(2, '0')).join(' ');
    const ascii = Array.from(row, (byte) =>
      byte >= PRINTABLE_FIRST && byte <= PRINTABLE_LAST ? String.fromCharCode(byte) : '.',
    ).join('');
    lines.push(
      `${offset.toString(16).padStart(8, '0')}  ${hex.padEnd(HEX_ROW_BYTES * 3 - 1)}  ${ascii}`,
    );
  }
  return lines.join('\n');
}
