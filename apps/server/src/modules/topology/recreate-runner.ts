import { canonical } from '@rabbit-ui/core/definitions/diff';
import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import { moveShovelName, moveShovelValue } from '@rabbit-ui/core/messages/move';
import type { BindingSpec, RecreateJob, RecreateStep } from '@rabbit-ui/core/topology/recreate';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form';
import type { Caller } from '../../platform/auth/caller.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';
import { moveByAmqp, queueState } from './amqp-queue-mover.js';
import type { ExchangeDraft, ObjectEditService, QueueDraft } from './object-edit.service.js';

/** Moving again when messages kept arriving (published straight to the queue's name). */
const MAX_MOVE_ROUNDS = 5;
const SHOVEL_POLL_MS = 1000;
/** The Management API counts messages once per statistics interval (5 s by default). */
const STATS_SETTLE_MS = 6000;

/** How messages get from one queue to another (docs/editing.md#moving-messages). */
export type Mover =
  | { kind: 'amqp'; url: string }
  | { kind: 'shovel'; brokerVersion: string }
  /** Only an empty queue can be edited. */
  | { kind: 'none' };

export interface RunContext {
  caller: Caller;
  connId: string;
  vhost: string;
  draft: { object: 'queue'; value: QueueDraft } | { object: 'exchange'; value: ExchangeDraft };
  mover: Mover;
  /** Queue name → type, for the queues the edit deletes (`if-empty` is classic-only). */
  queueTypes: ReadonlyMap<string, string>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs the steps of an edit in order; the first failure stops it. */
export class RecreateRunner {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
    private readonly objects: ObjectEditService,
  ) {}

  /** Never throws: the outcome is in `job` (and in `finish`'s error). */
  async run(
    ctx: RunContext,
    job: RecreateJob,
    steps: readonly RecreateStep[],
    finish: (error?: string) => void,
  ): Promise<void> {
    for (const [index, step] of steps.entries()) {
      const state = job.steps[index]!;
      state.state = 'running';
      try {
        await this.step(ctx, job, step);
        state.state = 'done';
      } catch (error) {
        state.state = 'failed';
        finish(
          `Stopped at "${state.label}": ${reasonOf(error)} The steps before it are done, ` +
            'the ones after it were not started.',
        );
        return;
      }
    }
    finish();
  }

  private async step(ctx: RunContext, job: RecreateJob, step: RecreateStep): Promise<void> {
    const { caller, connId, vhost, draft } = ctx;
    switch (step.kind) {
      case 'declare':
        if (draft.object === 'queue') {
          return this.objects.createQueue(caller, connId, vhost, step.name, draft.value);
        }
        return this.objects.createExchange(caller, connId, vhost, step.name, draft.value);
      case 'bind':
        return this.objects.createBinding(
          caller,
          connId,
          { vhost, ...refOf(step.binding) },
          step.binding.routingKey,
          step.binding.arguments,
        );
      case 'unbind':
        return this.unbind(ctx, step.binding);
      case 'move':
        return this.move(ctx, job, step.from, step.to);
      case 'delete':
        if (step.object === 'exchange') {
          return this.objects.deleteExchange(caller, connId, vhost, step.name, false);
        }
        await this.assertIdle(ctx, step.name);
        return this.objects.deleteQueue(caller, connId, vhost, step.name, {
          // a last guard against messages that arrived since the move; quorum queues refuse it
          ifEmpty: ctx.queueTypes.get(step.name) === 'classic',
          ifUnused: false,
        });
    }
  }

  /**
   * An application may start consuming while the edit runs; what it holds unacknowledged would
   * be lost with the queue, so the edit stops instead.
   */
  private async assertIdle(ctx: RunContext, queue: string): Promise<void> {
    // over AMQP exactly; a consumer leaving returns its unacknowledged messages to the queue
    const { consumers, unacked } =
      ctx.mover.kind === 'amqp'
        ? { ...(await queueState(ctx.mover.url, queue)), unacked: 0 }
        : await this.managementState(ctx, queue);
    if (consumers > 0 || unacked > 0) {
      throw new Error(
        `Queue ${queue} got consumers during the edit, so it was not deleted. Stop them and ` +
          'move its messages by hand.',
      );
    }
  }

  private async managementState(ctx: RunContext, queue: string) {
    const details = await this.registry.client(ctx.connId, ctx.caller).queue(ctx.vhost, queue);
    return {
      ready: details.messages_ready ?? 0,
      consumers: details.consumers ?? 0,
      unacked: details.messages_unacknowledged ?? 0,
    };
  }

  /** Bindings are removed by their properties key, which only the broker knows. */
  private async unbind(ctx: RunContext, binding: BindingSpec): Promise<void> {
    const ref = refOf(binding);
    const client = this.registry.client(ctx.connId, ctx.caller);
    const current = await client.bindingsBetween(
      ctx.vhost,
      ref.source,
      ref.destinationType,
      ref.destination,
    );
    const found = current.find(
      (existing) =>
        existing.routing_key === binding.routingKey &&
        canonical(existing.arguments) === canonical(binding.arguments),
    );
    if (found) {
      await this.objects.deleteBinding(
        ctx.caller,
        ctx.connId,
        { vhost: ctx.vhost, ...ref },
        found.properties_key,
      );
    }
  }

  private async move(ctx: RunContext, job: RecreateJob, from: string, to: string): Promise<void> {
    const { mover } = ctx;
    for (let round = 0; round < MAX_MOVE_ROUNDS; round++) {
      const left = await this.readyIn(ctx, from);
      if (left === 0) {
        return;
      }
      if (mover.kind === 'none') {
        throw new Error(
          `Queue ${from} holds ${left} messages and nothing can move them: the connection ` +
            'has no AMQP URL and the shovel plugin is not enabled.',
        );
      }
      const target = { vhost: ctx.vhost, queue: from, destination: { kind: 'queue', queue: to } };
      await this.guard.write(ctx.caller, ctx.connId, 'message.move', target, () =>
        mover.kind === 'amqp'
          ? moveByAmqp(mover.url, from, to, (count) => {
              job.moved += count;
            })
          : this.moveByShovel(ctx, from, to, mover.brokerVersion),
      );
    }
    throw new Error(`Queue ${from} kept receiving messages; it was not emptied.`);
  }

  /** Exact over AMQP; otherwise the Management API's count, read after it has caught up. */
  private async readyIn(ctx: RunContext, queue: string): Promise<number> {
    if (ctx.mover.kind === 'amqp') {
      return (await queueState(ctx.mover.url, queue)).ready;
    }
    await sleep(STATS_SETTLE_MS);
    return (await this.managementState(ctx, queue)).ready;
  }

  /**
   * A temporary shovel that deletes itself once it moved what the queue held when it started
   * (as the Move tool does, docs/messages.md#move-and-replay). Done when its parameter is gone.
   */
  private async moveByShovel(
    ctx: RunContext,
    from: string,
    to: string,
    brokerVersion: string,
  ): Promise<void> {
    const client = this.registry.client(ctx.connId, ctx.caller);
    const name = moveShovelName(from, new Date());
    const value: ShovelValue = moveShovelValue(
      ctx.vhost,
      from,
      { kind: 'queue', queue: to },
      brokerVersion,
    );
    await client.setParameter('shovel', ctx.vhost, name, value);
    for (;;) {
      await sleep(SHOVEL_POLL_MS);
      const [parameters, statuses] = await Promise.all([
        client.parameters('shovel', ctx.vhost),
        client.shovels(ctx.vhost).catch((error: unknown) => {
          // the status list needs rabbitmq_shovel_management; the parameter alone tells when done
          if (isManagementApiError(error) && error.kind === 'not_found') {
            return [];
          }
          throw error;
        }),
      ]);
      if (!parameters.some((parameter) => parameter.name === name)) {
        return;
      }
      const status = statuses.find((candidate) => candidate.name === name);
      if (status?.state === 'terminated') {
        throw new Error(`Shovel ${name} stopped: ${status.reason ?? 'no reason given'}.`);
      }
    }
  }
}

function refOf(spec: BindingSpec) {
  return {
    source: spec.source,
    destinationType: spec.destinationType,
    destination: spec.destination,
  };
}
