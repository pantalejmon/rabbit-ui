import { AppError } from '../http/app-error.js';
import { LoginThrottle } from './login-throttle.js';
import type { Principal } from './session-store.js';

const MS_PER_MINUTE = 60_000;
const MAX_LOGIN_FAILURES = 10;
const LOGIN_FAILURE_WINDOW_MS = 15 * MS_PER_MINUTE;
const MAX_TRACKED_CLIENTS = 10_000;
/** Password hashing is deliberately slow and memory-hungry; this bounds what sign-ins can use. */
const MAX_CONCURRENT_LOGINS = 4;

export interface PasswordVerifier {
  verify(username: string, password: string): Promise<Principal | undefined>;
}

/** Username and password sign-in with the abuse limits every password mode needs. */
export class PasswordLogin {
  private readonly throttle = new LoginThrottle({
    maxFailures: MAX_LOGIN_FAILURES,
    windowMs: LOGIN_FAILURE_WINDOW_MS,
    maxClients: MAX_TRACKED_CLIENTS,
  });
  private inProgress = 0;

  constructor(private readonly verifier: PasswordVerifier) {}

  /** The signed-in principal; throws `unauthenticated` or `rate_limited`. `client` is the caller's address. */
  async login(username: string, password: string, client: string): Promise<Principal> {
    const wait = this.throttle.retryAfterSeconds(client);
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60);
      throw new AppError(
        'rate_limited',
        `Too many failed sign-ins. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      );
    }
    if (this.inProgress >= MAX_CONCURRENT_LOGINS) {
      throw new AppError('rate_limited', 'The server is busy signing others in. Try again.');
    }
    this.inProgress++;
    let principal: Principal | undefined;
    try {
      principal = await this.verifier.verify(username, password);
    } finally {
      this.inProgress--;
    }
    if (!principal) {
      this.throttle.fail(client);
      throw new AppError('unauthenticated', 'Wrong username or password.');
    }
    this.throttle.succeed(client);
    return principal;
  }
}
