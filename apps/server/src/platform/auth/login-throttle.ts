export interface LoginThrottleOptions {
  maxFailures: number;
  windowMs: number;
  /** Clients tracked at most – the oldest are forgotten first. */
  maxClients: number;
  now?: () => number;
}

interface Failures {
  count: number;
  since: number;
}

/** Counts failed sign-ins per client address and blocks it for the rest of the window. */
export class LoginThrottle {
  private readonly failures = new Map<string, Failures>();
  private readonly now: () => number;

  constructor(private readonly options: LoginThrottleOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Seconds until `client` may try again, or 0 when it may now. */
  retryAfterSeconds(client: string): number {
    const entry = this.current(client);
    if (!entry || entry.count < this.options.maxFailures) {
      return 0;
    }
    return Math.ceil((entry.since + this.options.windowMs - this.now()) / 1000);
  }

  fail(client: string): void {
    const entry = this.current(client);
    if (entry) {
      entry.count++;
      return;
    }
    if (this.failures.size >= this.options.maxClients) {
      const oldest = this.failures.keys().next().value;
      if (oldest !== undefined) {
        this.failures.delete(oldest);
      }
    }
    this.failures.set(client, { count: 1, since: this.now() });
  }

  succeed(client: string): void {
    this.failures.delete(client);
  }

  private current(client: string): Failures | undefined {
    const entry = this.failures.get(client);
    if (entry && this.now() - entry.since >= this.options.windowMs) {
      this.failures.delete(client);
      return undefined;
    }
    return entry;
  }
}
