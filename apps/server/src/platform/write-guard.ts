import type { FastifyBaseLogger } from 'fastify';
import type { Caller } from './auth/caller.js';
import { AppError } from './http/app-error.js';

export interface WriteGuardOptions {
  /** Global switch from the server config. */
  serverReadOnly: boolean;
  /** Per-connection read-only flag. */
  isConnectionReadOnly: (connId: string) => boolean;
  log: FastifyBaseLogger;
}

/**
 * Every write against a broker goes through `write`: it enforces the read-only
 * flags server-side (the UI only mirrors them) and logs one `audit` line.
 */
export class WriteGuard {
  constructor(private readonly options: WriteGuardOptions) {}

  assertWritable(connId: string): void {
    if (this.options.serverReadOnly) {
      throw new AppError('read_only', 'This rabbit-ui server is read-only');
    }
    if (this.options.isConnectionReadOnly(connId)) {
      throw new AppError('read_only', `Connection "${connId}" is read-only`);
    }
  }

  async write<T>(
    caller: Caller,
    connId: string,
    action: string,
    target: Record<string, unknown>,
    fn: () => Promise<T>,
  ): Promise<T> {
    this.assertWritable(connId);
    const started = Date.now();
    const audit = { user: caller.principal.name, connection: connId, action, target };
    try {
      const result = await fn();
      this.options.log.info(
        { audit: { ...audit, ok: true, ms: Date.now() - started } },
        `audit: ${action}`,
      );
      return result;
    } catch (e) {
      this.options.log.warn(
        { audit: { ...audit, ok: false, error: (e as Error).message } },
        `audit: ${action} failed`,
      );
      throw e;
    }
  }
}
