import { normaliseTags } from '@rabbit-ui/core/capabilities/capabilities.logic';
import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import { AppError } from '../../platform/http/app.error.js';
import type { ConnectionRegistry } from './connection.registry.js';
import type { Caller } from '../../platform/auth/caller.dto.js';
import type { PasswordVerifier } from '../../platform/auth/password-login.dto.js';

/**
 * `auth.mode: rabbitmq`: the broker of one connection checks the password, and the session then
 * acts with those credentials on every connection (docs/configuration.md#rabbitmq).
 */
export class BrokerPasswordCheck implements PasswordVerifier {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly connectionId: string,
  ) {}

  async verify(username: string, password: string): Promise<Caller | undefined> {
    const login = { username, password };
    try {
      const me = await this.registry.loginClient(this.connectionId, login).whoami();
      // Tags count as groups, so access rules can follow what the broker already says.
      return { principal: { name: me.name, groups: normaliseTags(me.tags) }, brokerLogin: login };
    } catch (error) {
      if (!isManagementApiError(error)) {
        throw error;
      }
      if (error.kind === 'unauthorized') {
        return undefined;
      }
      // 401 "Not management user": the password is right, the user lacks a tag (docs/compatibility.md).
      if (error.kind === 'forbidden') {
        throw new AppError(
          'unauthenticated',
          `RabbitMQ user "${username}" may not use the management interface. ` +
            'It needs the management, monitoring or administrator tag.',
        );
      }
      throw new AppError('upstream', `RabbitMQ could not check the password: ${error.message}`);
    }
  }
}
