import { randomUUID } from 'node:crypto';
import type { RecreateJob, RecreateStep } from '@rabbit-ui/core/topology/recreate.dto';
import { stepLabel } from '@rabbit-ui/core/topology/recreate.logic';
import { AppError } from '../../platform/http/app.error.js';

/** Edits running at once per rabbit-ui server; each may hold an AMQP connection. */
const MAX_RUNNING = 3;
/** A finished edit stays readable this long, for the page that started it. */
const KEEP_FINISHED_MS = 15 * 60_000;

interface Entry {
  owner: string;
  job: RecreateJob;
  finishedAt?: number;
}

/**
 * Queue and exchange edits in progress, in memory: a restart forgets them, and with several
 * replicas the progress is on the one that started the edit (docs/editing.md).
 */
export class RecreateJobs {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  start(
    owner: string,
    head: Pick<RecreateJob, 'object' | 'vhost' | 'name' | 'newName'>,
    steps: readonly RecreateStep[],
  ): RecreateJob {
    this.prune();
    const running = [...this.entries.values()].filter((entry) => entry.job.status === 'running');
    if (running.length >= MAX_RUNNING) {
      throw new AppError('conflict', `${MAX_RUNNING} edits are running already. Wait for one.`);
    }
    const job: RecreateJob = {
      id: randomUUID(),
      ...head,
      status: 'running',
      steps: steps.map((step) => ({ label: stepLabel(step), state: 'pending' })),
      moved: 0,
    };
    this.entries.set(job.id, { owner, job });
    return job;
  }

  /** Marks the job finished; its object is no longer changed. */
  finish(job: RecreateJob, error?: string): void {
    job.status = error === undefined ? 'done' : 'failed';
    if (error !== undefined) {
      job.error = error;
    }
    const entry = this.entries.get(job.id);
    if (entry) {
      entry.finishedAt = this.now();
    }
  }

  /** Only whoever started an edit sees it; anyone else gets 404, as for an unknown id. */
  get(owner: string, id: string): RecreateJob {
    this.prune();
    const entry = this.entries.get(id);
    if (!entry || entry.owner !== owner) {
      throw new AppError('not_found', 'This edit is not known here – it may have expired.');
    }
    return entry.job;
  }

  private prune(): void {
    const cutoff = this.now() - KEEP_FINISHED_MS;
    for (const [id, entry] of this.entries) {
      if (entry.finishedAt !== undefined && entry.finishedAt < cutoff) {
        this.entries.delete(id);
      }
    }
  }
}
