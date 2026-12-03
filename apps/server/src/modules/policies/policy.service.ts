import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type { Policy } from '@rabbit-ui/core/management/resources';
import { ValidationError } from '../../platform/http/validation.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

export type PolicyDraft = Omit<Policy, 'name' | 'vhost'>;

export interface PolicyList {
  policies: Policy[];
  operatorPolicies: Policy[];
  /** Listing operator policies needs more than the `policymaker` tag on some versions. */
  operatorAvailable: boolean;
}

export class PolicyService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  async list(connId: string, vhost: string | undefined): Promise<PolicyList> {
    const client = this.registry.client(connId);
    const [policies, operatorPolicies] = await Promise.all([
      client.policies(vhost),
      client.operatorPolicies(vhost).catch((e: unknown) => {
        if (isManagementApiError(e) && (e.kind === 'forbidden' || e.kind === 'unauthorized')) {
          return undefined;
        }
        throw e;
      }),
    ]);
    return {
      policies,
      operatorPolicies: operatorPolicies ?? [],
      operatorAvailable: operatorPolicies !== undefined,
    };
  }

  async save(
    connId: string,
    vhost: string,
    name: string,
    draft: PolicyDraft,
    operator: boolean,
  ): Promise<void> {
    try {
      new RegExp(draft.pattern);
    } catch (e) {
      throw new ValidationError([
        { path: 'pattern', message: `Invalid regular expression: ${(e as Error).message}` },
      ]);
    }
    await this.guard.write(
      connId,
      operator ? 'operator-policy.set' : 'policy.set',
      { vhost, name, pattern: draft.pattern },
      () => this.registry.client(connId).setPolicy(vhost, name, draft, operator),
    );
  }

  async remove(connId: string, vhost: string, name: string, operator: boolean): Promise<void> {
    await this.guard.write(
      connId,
      operator ? 'operator-policy.delete' : 'policy.delete',
      { vhost, name },
      () => this.registry.client(connId).deletePolicy(vhost, name, operator),
    );
  }
}
