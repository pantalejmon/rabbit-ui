import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type { Arguments } from '@rabbit-ui/core/management/resources';
import { canonical } from '@rabbit-ui/core/definitions/diff';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments';
import {
  queueArguments,
  validateExchange,
  validateQueue,
  type EditIssue,
} from '@rabbit-ui/core/topology/object-validation';
import { AppError } from '../../platform/http/app-error.js';
import { ValidationError } from '../../platform/http/validation.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { Caller } from '../../platform/auth/caller.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

export interface ExchangeDraft {
  type: string;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: Arguments;
}

export interface QueueDraft {
  type: QueueKind;
  durable: boolean;
  autoDelete: boolean;
  arguments: Arguments;
}

export interface BindingRef {
  vhost: string;
  source: string;
  destinationType: 'queue' | 'exchange';
  destination: string;
}

/** Creating and removing exchanges, queues and bindings – validated before the broker sees them. */
export class ObjectEditService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  async createExchange(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    draft: ExchangeDraft,
  ): Promise<void> {
    rejectIssues(validateExchange({ name, ...draft }));
    this.guard.assertWritable(caller, connId, 'exchange.create');
    const client = this.registry.client(connId, caller);
    await assertAbsent(() => client.exchange(vhost, name), `Exchange "${name}"`);
    await this.guard.write(
      caller,
      connId,
      'exchange.create',
      { vhost, name, type: draft.type },
      () =>
        client.createExchange(vhost, name, {
          type: draft.type,
          durable: draft.durable,
          auto_delete: draft.autoDelete,
          internal: draft.internal,
          arguments: draft.arguments,
        }),
    );
  }

  async deleteExchange(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    ifUnused: boolean,
  ): Promise<void> {
    await this.guard.write(caller, connId, 'exchange.delete', { vhost, name }, () =>
      this.registry.client(connId, caller).deleteExchange(vhost, name, { ifUnused }),
    );
  }

  async createQueue(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    draft: QueueDraft,
  ): Promise<void> {
    const input = { name, ...draft };
    rejectIssues(validateQueue(input));
    this.guard.assertWritable(caller, connId, 'queue.create');
    const client = this.registry.client(connId, caller);
    await assertAbsent(() => client.queue(vhost, name), `Queue "${name}"`);
    await this.guard.write(caller, connId, 'queue.create', { vhost, name, type: draft.type }, () =>
      client.createQueue(vhost, name, {
        durable: draft.durable,
        auto_delete: draft.autoDelete,
        arguments: queueArguments(input),
      }),
    );
  }

  async deleteQueue(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    opts: { ifEmpty: boolean; ifUnused: boolean },
  ): Promise<void> {
    await this.guard.write(caller, connId, 'queue.delete', { vhost, name }, () =>
      this.registry.client(connId, caller).deleteQueue(vhost, name, opts),
    );
  }

  async purgeQueue(caller: Caller, connId: string, vhost: string, name: string): Promise<void> {
    await this.guard.write(caller, connId, 'queue.purge', { vhost, name }, () =>
      this.registry.client(connId, caller).purgeQueue(vhost, name),
    );
  }

  async createBinding(
    caller: Caller,
    connId: string,
    ref: BindingRef,
    routingKey: string,
    args: Arguments,
  ): Promise<void> {
    if (ref.source === '') {
      throw new ValidationError([
        { path: 'source', message: 'The default exchange cannot be bound explicitly' },
      ]);
    }
    if (ref.destinationType === 'exchange' && ref.destination === ref.source) {
      throw new ValidationError([
        { path: 'destination', message: 'An exchange cannot be bound to itself' },
      ]);
    }
    await this.guard.write(caller, connId, 'binding.create', { ...ref, routingKey }, () =>
      this.registry
        .client(connId, caller)
        .createBinding(ref.vhost, ref.source, ref.destinationType, ref.destination, {
          routing_key: routingKey,
          arguments: args,
        }),
    );
  }

  /**
   * RabbitMQ cannot change a binding (docs/editing.md#bindings): the new one is added first, so
   * messages keep flowing, then the old one is removed. Nothing happens when key and arguments
   * stay the same – the broker would take the "new" binding for the old one.
   */
  async replaceBinding(
    caller: Caller,
    connId: string,
    ref: BindingRef,
    propertiesKey: string,
    routingKey: string,
    args: Arguments,
  ): Promise<void> {
    // both writes or neither: a read-only caller must not get only the new binding
    this.guard.assertWritable(caller, connId, 'binding.create');
    this.guard.assertWritable(caller, connId, 'binding.delete');
    const client = this.registry.client(connId, caller);
    const current = await client.bindingsBetween(
      ref.vhost,
      ref.source,
      ref.destinationType,
      ref.destination,
    );
    const old = current.find((binding) => binding.properties_key === propertiesKey);
    if (!old) {
      throw new AppError('not_found', 'The binding no longer exists – it may have been deleted.');
    }
    if (old.routing_key === routingKey && canonical(old.arguments) === canonical(args)) {
      return;
    }
    await this.createBinding(caller, connId, ref, routingKey, args);
    try {
      await this.deleteBinding(caller, connId, ref, propertiesKey);
    } catch (error) {
      const reason = isManagementApiError(error) ? error.message : 'the broker refused';
      throw new AppError(
        'upstream',
        `The new binding was created, but the old one could not be removed (${reason}). Delete it from the graph.`,
      );
    }
  }

  async deleteBinding(
    caller: Caller,
    connId: string,
    ref: BindingRef,
    propertiesKey: string,
  ): Promise<void> {
    await this.guard.write(caller, connId, 'binding.delete', { ...ref, propertiesKey }, () =>
      this.registry
        .client(connId, caller)
        .deleteBinding(ref.vhost, ref.source, ref.destinationType, ref.destination, propertiesKey),
    );
  }
}

function rejectIssues(issues: readonly EditIssue[]): void {
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new ValidationError(
      errors.map((error) => ({ path: error.field, message: error.message })),
    );
  }
}

/** PUT on an existing object either does nothing or fails with PRECONDITION_FAILED – refuse it up front (409). */
async function assertAbsent(probe: () => Promise<unknown>, what: string): Promise<void> {
  try {
    await probe();
  } catch (error) {
    if (isManagementApiError(error) && error.kind === 'not_found') {
      return;
    }
    throw error;
  }
  throw new AppError('conflict', `${what} already exists`);
}
