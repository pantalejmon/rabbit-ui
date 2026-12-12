export interface CookieOptions {
  secure: boolean;
  /** Omitted: a browser-session cookie. 0 deletes it. */
  maxAgeSeconds?: number;
}
