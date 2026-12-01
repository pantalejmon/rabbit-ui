import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from './config.js';
import { RegistryError, type ConnectionRegistry } from './connections.js';

/**
 * Every write against a broker goes through `guard.write`: it enforces the
 * global and per-connection read-only flags (server-side – the UI only mirrors
 * them) and writes an audit line to the log.
 */
export class WriteGuard {
  constructor(
    private readonly config: AppConfig,
    private readonly registry: ConnectionRegistry,
    private readonly log: FastifyBaseLogger,
  ) {}

  assertWritable(connId: string): void {
    if (this.config.server.readOnly)
      throw new RegistryError('read_only', 'This rabbit-ui server is read-only');
    if (this.registry.isReadOnly(connId))
      throw new RegistryError('read_only', `Connection "${connId}" is read-only`);
  }

  async write<T>(
    connId: string,
    action: string,
    target: Record<string, unknown>,
    fn: () => Promise<T>,
  ): Promise<T> {
    this.assertWritable(connId);
    const started = Date.now();
    try {
      const result = await fn();
      this.log.info(
        { audit: { connection: connId, action, target, ok: true, ms: Date.now() - started } },
        `audit: ${action}`,
      );
      return result;
    } catch (e) {
      this.log.warn(
        { audit: { connection: connId, action, target, ok: false, error: (e as Error).message } },
        `audit: ${action} failed`,
      );
      throw e;
    }
  }
}
