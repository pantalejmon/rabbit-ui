import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type { GuardedAction } from '@rabbit-ui/core/platform/access';
import { validateExchange, validateQueue } from '@rabbit-ui/core/topology/object-validation';
import {
  bindingSpecs,
  exchangeRecreatePlan,
  queueRecreatePlan,
  recreateTempName,
  type RecreateJob,
  type RecreateStep,
} from '@rabbit-ui/core/topology/recreate';
import type { Caller } from '../../platform/auth/caller.js';
import { AppError } from '../../platform/http/app-error.js';
import { ValidationError } from '../../platform/http/validation.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';
import type { ExchangeDraft, QueueDraft } from './object-edit.service.js';
import type { RecreateJobs } from './recreate-jobs.js';
import type { Mover, RecreateRunner, RunContext } from './recreate-runner.js';

export interface QueueEdit {
  name: string;
  draft: QueueDraft;
}

export interface ExchangeEdit {
  name: string;
  draft: ExchangeDraft;
}

const QUEUE_ACTIONS: readonly GuardedAction[] = [
  'queue.create',
  'queue.delete',
  'binding.create',
  'binding.delete',
  'message.move',
];
const EXCHANGE_ACTIONS: readonly GuardedAction[] = [
  'exchange.create',
  'exchange.delete',
  'binding.create',
];

function rejectErrors(issues: readonly { severity: string; field: string; message: string }[]) {
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new ValidationError(
      errors.map((error) => ({ path: error.field, message: error.message })),
    );
  }
}

/**
 * Edits of queues and exchanges (docs/editing.md#editing-queues-and-exchanges): everything is
 * checked before the first write, then the steps run in the background and the page follows
 * the job.
 */
export class RecreateService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
    private readonly runner: RecreateRunner,
    private readonly jobs: RecreateJobs,
  ) {}

  async editQueue(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    edit: QueueEdit,
  ): Promise<RecreateJob> {
    rejectErrors(validateQueue({ name: edit.name, ...edit.draft }));
    this.assertWritable(caller, connId, QUEUE_ACTIONS);
    const client = this.registry.client(connId, caller);
    const queue = await client.queue(vhost, name);
    if (queue.exclusive) {
      throw new AppError(
        'conflict',
        'An exclusive queue belongs to its connection; it cannot be edited.',
      );
    }
    if (queue.type === 'stream') {
      throw new AppError(
        'conflict',
        'A stream keeps its messages; they cannot be moved to a new queue.',
      );
    }
    // A consumer keeps what it has not acknowledged – with a large prefetch, everything – and
    // that would go with the queue. Measured: docs/compatibility.md.
    const consumers = queue.consumers ?? 0;
    if (consumers > 0) {
      throw new AppError(
        'conflict',
        `The queue has ${consumers} consumers. Stop them first: a consumer keeps the messages it has not acknowledged, and they would be lost with the queue.`,
      );
    }
    if (edit.name !== name) {
      await this.assertAbsent(() => client.queue(vhost, edit.name), `Queue "${edit.name}"`);
    }
    const mover = await this.mover(caller, connId, vhost);
    if (mover.kind === 'none' && (queue.messages ?? 0) > 0) {
      throw new AppError(
        'conflict',
        `The queue holds ${queue.messages} messages and nothing can move them: add an AMQP URL to the connection or enable the shovel plugin.`,
      );
    }
    const temp = recreateTempName(name, new Date());
    const bindings = bindingSpecs(await client.queueBindings(vhost, name));
    const steps = queueRecreatePlan(name, edit.name, bindings, temp);
    const queueTypes = new Map([
      [name, queue.type ?? 'classic'],
      [temp, edit.draft.type],
    ]);
    return this.start(caller, connId, { object: 'queue', vhost, name, newName: edit.name }, steps, {
      caller,
      connId,
      vhost,
      draft: { object: 'queue', value: edit.draft },
      mover,
      queueTypes,
    });
  }

  async editExchange(
    caller: Caller,
    connId: string,
    vhost: string,
    name: string,
    edit: ExchangeEdit,
  ): Promise<RecreateJob> {
    if (name === '' || name.startsWith('amq.')) {
      throw new AppError('conflict', 'Built-in exchanges cannot be edited.');
    }
    rejectErrors(validateExchange({ name: edit.name, ...edit.draft }));
    this.assertWritable(caller, connId, EXCHANGE_ACTIONS);
    const client = this.registry.client(connId, caller);
    await client.exchange(vhost, name);
    if (edit.name !== name) {
      await this.assertAbsent(() => client.exchange(vhost, edit.name), `Exchange "${edit.name}"`);
    }
    const [outgoing, incoming] = await Promise.all([
      client.exchangeBindings(vhost, name, 'source'),
      client.exchangeBindings(vhost, name, 'destination'),
    ]);
    const steps = exchangeRecreatePlan(
      name,
      edit.name,
      // a binding of the exchange to itself would be made twice
      bindingSpecs(outgoing).filter((spec) => spec.destination !== name),
      bindingSpecs(incoming).filter((spec) => spec.source !== name),
    );
    return this.start(
      caller,
      connId,
      { object: 'exchange', vhost, name, newName: edit.name },
      steps,
      {
        caller,
        connId,
        vhost,
        draft: { object: 'exchange', value: edit.draft },
        mover: { kind: 'none' },
        queueTypes: new Map(),
      },
    );
  }

  job(caller: Caller, connId: string, id: string): RecreateJob {
    return this.jobs.get(ownerOf(caller, connId), id);
  }

  private start(
    caller: Caller,
    connId: string,
    head: Pick<RecreateJob, 'object' | 'vhost' | 'name' | 'newName'>,
    steps: readonly RecreateStep[],
    ctx: RunContext,
  ): RecreateJob {
    const job = this.jobs.start(ownerOf(caller, connId), head, steps);
    void this.runner.run(ctx, job, steps, (error) => this.jobs.finish(job, error));
    return job;
  }

  /** AMQP when the connection has a URL (exact, no plugin), else a shovel, else nothing. */
  private async mover(caller: Caller, connId: string, vhost: string): Promise<Mover> {
    const url = this.registry.amqpUrl(connId, vhost, caller);
    if (url !== undefined) {
      return { kind: 'amqp', url };
    }
    const capabilities = await this.registry.capabilities(connId, caller);
    return capabilities.features['shovels.manage'].status === 'unavailable'
      ? { kind: 'none' }
      : { kind: 'shovel', brokerVersion: capabilities.broker.version };
  }

  private assertWritable(caller: Caller, connId: string, actions: readonly GuardedAction[]) {
    for (const action of actions) {
      this.guard.assertWritable(caller, connId, action);
    }
  }

  private async assertAbsent(read: () => Promise<unknown>, what: string): Promise<void> {
    try {
      await read();
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        return;
      }
      throw error;
    }
    throw new AppError('conflict', `${what} already exists.`);
  }
}

/** An edit is visible to whoever started it, on the connection it runs on. */
function ownerOf(caller: Caller, connId: string): string {
  return `${connId}\n${caller.principal.name}`;
}
