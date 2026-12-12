import type { FederationListResponse } from '@rabbit-ui/core/federation/contract.dto';
import { federationOverview } from '@rabbit-ui/core/federation/overview.logic';
import {
  upstreamSetFormFromValue,
  upstreamSetValueFromForm,
  validateUpstreamSet,
} from '@rabbit-ui/core/federation/upstream-set.logic';
import {
  UPSTREAM_URI_KEYS,
  upstreamFormFromValue,
  validateUpstream,
} from '@rabbit-ui/core/federation/upstream.logic';
import type { UpstreamValue } from '@rabbit-ui/core/federation/upstream.dto';
import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import { hasErrors } from '@rabbit-ui/core/platform/form-issue.logic';
import { redactUriFields } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import { restoreMaskedPasswords } from '@rabbit-ui/core/shovels/secrets.logic';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

const UPSTREAM = 'federation-upstream';
const UPSTREAM_SET = 'federation-upstream-set';

/** "Not permitted / not installed" – the page degrades with a note instead of failing. */
function isUnavailable(error: unknown): boolean {
  return (
    isManagementApiError(error) && ['forbidden', 'unauthorized', 'not_found'].includes(error.kind)
  );
}

const redact = (upstreamValue: UpstreamValue) => redactUriFields(upstreamValue, UPSTREAM_URI_KEYS);

/**
 * Federation upstreams, upstream sets and links (docs/federation.md). Like shovels, upstream
 * URIs leave the server with `***` instead of passwords, and a `***` sent back is restored.
 */
export class FederationService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  async list(caller: Caller, connId: string): Promise<FederationListResponse> {
    const client = this.registry.client(connId, caller);
    const notes = new Set<string>();
    /** Lets a read fail for want of a tag or plugin, noting why the page lacks it. */
    const hidden =
      (note: (error: unknown) => string) =>
      (error: unknown): undefined => {
        if (!isUnavailable(error)) {
          throw error;
        }
        notes.add(note(error));
        return undefined;
      };
    const needsPolicymaker = () =>
      'Upstreams, sets and policies are hidden – reading them requires the "policymaker" tag.';
    const [upstreams, sets, policies, links] = await Promise.all([
      client.parameters<UpstreamValue>(UPSTREAM).catch(hidden(needsPolicymaker)),
      client.parameters(UPSTREAM_SET).catch(hidden(needsPolicymaker)),
      client.policies().catch(hidden(needsPolicymaker)),
      client
        .federationLinks()
        .catch(
          hidden((error) =>
            isManagementApiError(error) && error.kind === 'not_found'
              ? 'Link status is unavailable – the rabbitmq_federation_management plugin is not enabled.'
              : 'Link status is hidden – it requires the "monitoring" tag.',
          ),
        ),
    ]);
    const overview = federationOverview({
      upstreams: upstreams ?? [],
      sets: sets ?? [],
      links: links ?? [],
      policies: policies ?? [],
    });
    return {
      ...overview,
      links: links ?? [],
      definitionsAvailable: upstreams !== undefined && sets !== undefined,
      linksAvailable: links !== undefined,
      notes: [...notes],
    };
  }

  /** Creates or replaces an upstream. Returns whether it is new. */
  async saveUpstream(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    submitted: UpstreamValue,
  ): Promise<boolean> {
    this.guard.assertWritable(caller, connId, 'federation.upstream.save');
    const issues = validateUpstream(upstreamFormFromValue(name, vhost, submitted));
    if (hasErrors(issues)) {
      throw new ValidationError(issues.filter((issue) => issue.severity === 'error'));
    }
    const previous = await this.stored<UpstreamValue>(caller, connId, UPSTREAM, vhost, name);
    const { value, unresolved } = restoreMaskedPasswords(
      submitted,
      previous,
      this.registry.knownCredentials(),
      UPSTREAM_URI_KEYS,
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
      'federation.upstream.save',
      { vhost, name },
      () => this.registry.client(connId, caller).setParameter(UPSTREAM, vhost, name, value),
      { before: previous && redact(previous), after: redact(value) },
    );
    return previous === undefined;
  }

  async removeUpstream(caller: Caller, connId: string, vhost: string, name: string): Promise<void> {
    // Only for the audit entry – the delete itself decides what fails.
    const previous = await this.stored<UpstreamValue>(caller, connId, UPSTREAM, vhost, name).catch(
      () => undefined,
    );
    await this.guard.write(
      caller,
      connId,
      'federation.upstream.delete',
      { vhost, name },
      () => this.registry.client(connId, caller).deleteParameter(UPSTREAM, vhost, name),
      { before: previous && redact(previous) },
    );
  }

  /** Creates or replaces an upstream set. Returns whether it is new. */
  async saveSet(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    submitted: unknown[],
  ): Promise<boolean> {
    this.guard.assertWritable(caller, connId, 'federation.set.save');
    const client = this.registry.client(connId, caller);
    const form = upstreamSetFormFromValue(name, vhost, submitted);
    const existing = (await client.parameters(UPSTREAM, vhost)).map((parameter) => parameter.name);
    const issues = validateUpstreamSet(form, existing);
    if (hasErrors(issues)) {
      throw new ValidationError(issues.filter((issue) => issue.severity === 'error'));
    }
    const previous = await this.stored(caller, connId, UPSTREAM_SET, vhost, name);
    const value = upstreamSetValueFromForm(form);
    await this.guard.write(
      caller,
      connId,
      'federation.set.save',
      { vhost, name },
      () => client.setParameter(UPSTREAM_SET, vhost, name, value),
      { before: previous, after: value },
    );
    return previous === undefined;
  }

  async removeSet(caller: Caller, connId: string, vhost: string, name: string): Promise<void> {
    const previous = await this.stored(caller, connId, UPSTREAM_SET, vhost, name).catch(
      () => undefined,
    );
    await this.guard.write(
      caller,
      connId,
      'federation.set.delete',
      { vhost, name },
      () => this.registry.client(connId, caller).deleteParameter(UPSTREAM_SET, vhost, name),
      { before: previous },
    );
  }

  async restartLink(
    caller: Caller,
    connId: string,
    vhost: string,
    node: string,
    id: string,
  ): Promise<void> {
    await this.guard.write(caller, connId, 'federation.link.restart', { vhost, name: id }, () =>
      this.registry.client(connId, caller).restartFederationLink(vhost, id, node),
    );
  }

  private async stored<TValue>(
    caller: Caller,
    connId: string,
    component: string,
    vhost: string,
    name: string,
  ): Promise<TValue | undefined> {
    try {
      return (await this.registry.client(connId, caller).parameter<TValue>(component, vhost, name))
        .value;
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        return undefined;
      }
      throw error;
    }
  }
}
