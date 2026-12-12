import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type { ShovelStatus } from '@rabbit-ui/core/management/resources.dto';
import type { ShovelCheckResult, ShovelListResponse } from '@rabbit-ui/core/shovels/contract.dto';
import { shovelFormFromValue } from '@rabbit-ui/core/shovels/form.logic';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form.dto';
import {
  mergeShovels,
  redactShovelValue,
  SHOVEL_URI_KEYS,
} from '@rabbit-ui/core/shovels/list.logic';
import { restoreMaskedPasswords } from '@rabbit-ui/core/shovels/secrets.logic';
import { hasErrors } from '@rabbit-ui/core/platform/form-issue.logic';
import { validateShovel } from '@rabbit-ui/core/shovels/validation.logic';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import { ShovelConnectivityCheck } from './shovel-connectivity.check.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

/** "Not permitted / not installed" – the list degrades with a note instead of failing. */
function isUnavailable(error: unknown): boolean {
  return (
    isManagementApiError(error) && ['forbidden', 'unauthorized', 'not_found'].includes(error.kind)
  );
}

/**
 * Dynamic shovels. Passwords never leave the server: definitions are listed
 * with `***`, and a `***` sent back is replaced by the stored password.
 */
export class ShovelService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  async list(caller: Caller, connId: string): Promise<ShovelListResponse> {
    const client = this.registry.client(connId, caller);
    const notes: string[] = [];
    const [definitions, statuses] = await Promise.all([
      client.parameters<ShovelValue>('shovel').catch((error: unknown) => {
        if (!isUnavailable(error)) {
          throw error;
        }
        notes.push(
          'Definitions are hidden – reading runtime parameters requires the "policymaker" tag.',
        );
        return undefined;
      }),
      client.shovels().catch((error: unknown): ShovelStatus[] | undefined => {
        if (!isUnavailable(error)) {
          throw error;
        }
        notes.push(
          isManagementApiError(error) && error.kind === 'not_found'
            ? 'Shovel status is unavailable – the rabbitmq_shovel_management plugin is not enabled.'
            : 'Shovel status is hidden – it requires the "monitoring" tag.',
        );
        return undefined;
      }),
    ]);
    return {
      rows: mergeShovels(definitions, statuses),
      definitionsAvailable: definitions !== undefined,
      statusAvailable: statuses !== undefined,
      notes,
    };
  }

  /** Creates or replaces a shovel. Returns whether it is new. */
  async save(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    submitted: ShovelValue,
  ): Promise<boolean> {
    this.guard.assertWritable(caller, connId, 'shovel.save');
    const issues = validateShovel(shovelFormFromValue(name, vhost, submitted));
    if (hasErrors(issues)) {
      throw new ValidationError(issues.filter((issue) => issue.severity === 'error'));
    }
    const previous = await this.stored(caller, connId, vhost, name);
    const { value, unresolved } = restoreMaskedPasswords(
      submitted,
      previous,
      this.registry.knownCredentials(),
      SHOVEL_URI_KEYS,
    );
    if (unresolved.length > 0) {
      throw new ValidationError(
        unresolved.map((uri) => ({
          path: 'uri',
          message: `Password for ${uri} is unknown – enter it in the URI`,
        })),
      );
    }
    await this.guard.write(
      caller,
      connId,
      'shovel.save',
      { vhost, name },
      () => this.registry.client(connId, caller).setParameter('shovel', vhost, name, value),
      { before: previous && redactShovelValue(previous), after: redactShovelValue(value) },
    );
    return previous === undefined;
  }

  async remove(caller: Caller, connId: string, vhost: string, name: string): Promise<void> {
    // Only for the audit entry – the delete itself decides what fails.
    const previous = await this.stored(caller, connId, vhost, name).catch(() => undefined);
    await this.guard.write(
      caller,
      connId,
      'shovel.delete',
      { vhost, name },
      () => this.registry.client(connId, caller).deleteParameter('shovel', vhost, name),
      { before: previous && redactShovelValue(previous) },
    );
  }

  async restart(caller: Caller, connId: string, vhost: string, name: string): Promise<void> {
    await this.guard.write(caller, connId, 'shovel.restart', { vhost, name }, () =>
      this.registry.client(connId, caller).restartShovel(vhost, name),
    );
  }

  /** Connectivity check of an unsaved definition. Never writes anything. */
  async check(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string | undefined,
    submitted: ShovelValue,
  ): Promise<ShovelCheckResult> {
    this.guard.assertAllowed(caller, connId, 'shovel.check');
    const previous = name
      ? await this.stored(caller, connId, vhost, name).catch(() => undefined)
      : undefined;
    const { value, unresolved } = restoreMaskedPasswords(
      submitted,
      previous,
      this.registry.knownCredentials(),
      SHOVEL_URI_KEYS,
    );
    return new ShovelConnectivityCheck(this.registry.client(connId, caller), vhost, unresolved).run(
      value,
    );
  }

  private async stored(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
  ): Promise<ShovelValue | undefined> {
    try {
      return (
        await this.registry.client(connId, caller).parameter<ShovelValue>('shovel', vhost, name)
      ).value;
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        return undefined;
      }
      throw error;
    }
  }
}
