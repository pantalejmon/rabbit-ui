/** A payload in every form the viewer can show. */
export interface PayloadViews {
  bytes: Uint8Array;
  /** Present when the bytes are valid UTF-8. */
  text?: string;
  /** Present when the text parses as JSON: pretty-printed. */
  json?: string;
}
