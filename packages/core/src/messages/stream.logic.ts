import type { ViewedMessage } from './peek.dto.js';
import type { StreamFilter } from './stream.dto.js';

export function isFilterEmpty(filter: StreamFilter | undefined): boolean {
  return !filter?.text && !filter?.header?.key;
}

function headerText(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}

export function matchesStreamFilter(message: ViewedMessage, filter: StreamFilter): boolean {
  if (filter.text) {
    if (message.payload_encoding !== 'string') {
      return false;
    }
    if (!message.payload.toLowerCase().includes(filter.text.toLowerCase())) {
      return false;
    }
  }
  const wanted = filter.header;
  if (wanted?.key) {
    const headers = message.properties.headers ?? {};
    if (!Object.hasOwn(headers, wanted.key)) {
      return false;
    }
    if (wanted.value !== undefined && headerText(headers[wanted.key]) !== wanted.value) {
      return false;
    }
  }
  return true;
}
