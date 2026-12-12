export interface Current {
  connId: string | undefined;
  section: string | undefined;
  /** Selected virtual host; undefined means all. */
  vhost: string | undefined;
}
