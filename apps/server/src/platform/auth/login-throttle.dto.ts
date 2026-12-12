export interface LoginThrottleOptions {
  maxFailures: number;
  windowMs: number;
  /** Clients tracked at most – the oldest are forgotten first. */
  maxClients: number;
  now?: () => number;
}
