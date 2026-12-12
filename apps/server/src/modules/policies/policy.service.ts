import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type { Caller } from '../../platform/auth/caller.dto.js';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { PolicyDraft, PolicyList } from './policy.dto.js';

export class PolicyService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  async list(caller: Caller, connId: string, vhost: string | undefined): Promise<PolicyList> {
    const client = this.registry.client(connId, caller);
    const [policies, operatorPolicies] = await Promise.all([
      client.policies(vhost),
      client.operatorPolicies(vhost).catch((error: unknown) => {
        if (
          isManagementApiError(error) &&
          (error.kind === 'forbidden' || error.kind === 'unauthorized')
        ) {
          return undefined;
        }
        throw error;
      }),
    ]);
    return {
      policies,
      operatorPolicies: operatorPolicies ?? [],
      operatorAvailable: operatorPolicies !== undefined,
    };
  }

  async save(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    draft: PolicyDraft,
    operator: boolean,
  ): Promise<void> {
    try {
      new RegExp(draft.pattern);
    } catch (error) {
      throw new ValidationError([
        { path: 'pattern', message: `Invalid regular expression: ${(error as Error).message}` },
      ]);
    }
    const before = await this.current(caller, connId, vhost, name, operator);
    await this.guard.write(
      caller,
      connId,
      operator ? 'operator-policy.set' : 'policy.set',
      { vhost, name, pattern: draft.pattern },
      () => this.registry.client(connId, caller).setPolicy(vhost, name, draft, operator),
      { before, after: draft },
    );
  }

  async remove(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    operator: boolean,
  ): Promise<void> {
    const before = await this.current(caller, connId, vhost, name, operator);
    await this.guard.write(
      caller,
      connId,
      operator ? 'operator-policy.delete' : 'policy.delete',
      { vhost, name },
      () => this.registry.client(connId, caller).deletePolicy(vhost, name, operator),
      { before },
    );
  }

  /** The stored policy for the audit log; `undefined` when new or not readable. */
  private async current(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    operator: boolean,
  ): Promise<unknown> {
    const client = this.registry.client(connId, caller);
    // Missing only from the audit entry when unreadable – the write itself decides what fails.
    const list = await (operator ? client.operatorPolicies(vhost) : client.policies(vhost)).catch(
      () => [],
    );
    return list.find((policy) => policy.name === name);
  }
}
