/**
 * Runs one job at a time and keeps only the newest of those waiting: a layout of a structure that
 * changed again before it started is dropped, not computed. A running job is never interrupted,
 * so a graph whose structure keeps changing still gets laid out (docs/topology.md#layout).
 */
export class LatestOnlyQueue<TJob extends { id: number }> {
  private running: number | undefined;
  private waiting: TJob | undefined;

  constructor(
    private readonly start: (job: TJob) => void,
    /** Called for a waiting job a newer one replaced. */
    private readonly drop: (job: TJob) => void,
  ) {}

  push(job: TJob): void {
    if (this.running === undefined) {
      this.running = job.id;
      this.start(job);
      return;
    }
    if (this.waiting) {
      this.drop(this.waiting);
    }
    this.waiting = job;
  }

  /** The running job `id` finished; the newest waiting one, if any, starts. */
  done(id: number): void {
    if (id !== this.running) {
      return;
    }
    this.running = undefined;
    const next = this.waiting;
    this.waiting = undefined;
    if (next) {
      this.push(next);
    }
  }
}
