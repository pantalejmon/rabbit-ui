import { PrometheusError } from './prometheus-error.js';

export const BYTES_PER_MB = 1024 * 1024;

/** The body of `res` as text, refused once it grows over `limit` bytes. */
export async function readLimited(res: Response, limit: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new PrometheusError(`The metrics are larger than ${limit / BYTES_PER_MB} MB`);
    }
    text += decoder.decode(value, { stream: true });
  }
}
