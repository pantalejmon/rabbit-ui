import type { ManagementAuth } from './client.dto.js';

/** The `authorization` header for `auth` – shared with the Prometheus server client. */
export function authHeaders(auth: ManagementAuth): Record<string, string> {
  switch (auth.type) {
    case 'basic':
      return { authorization: 'Basic ' + base64(`${auth.username}:${auth.password}`) };
    case 'bearer':
      return { authorization: `Bearer ${auth.token}` };
    case 'none':
      return {};
  }
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const byte of bytes) {
    bin += String.fromCharCode(byte);
  }
  return btoa(bin);
}
