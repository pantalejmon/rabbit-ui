import { describe, expect, it } from 'vitest';
import { LatestOnlyQueue } from '../src/modules/topology/canvas/latest-only.queue';

function queue() {
  const started: number[] = [];
  const dropped: number[] = [];
  const onlyQueue = new LatestOnlyQueue<{ id: number }>(
    (job) => started.push(job.id),
    (job) => dropped.push(job.id),
  );
  return { latest: onlyQueue, started, dropped };
}

describe('LatestOnlyQueue', () => {
  it('starts a job at once when nothing runs', () => {
    const { latest, started } = queue();
    latest.push({ id: 1 });
    expect(started).toEqual([1]);
  });

  it('keeps only the newest waiting job and starts it when the running one is done', () => {
    const { latest, started, dropped } = queue();
    latest.push({ id: 1 });
    latest.push({ id: 2 });
    latest.push({ id: 3 });
    expect(dropped).toEqual([2]);
    latest.done(1);
    expect(started).toEqual([1, 3]);
  });

  it('never interrupts the running job, so a busy structure still gets laid out', () => {
    const { latest, started } = queue();
    latest.push({ id: 1 });
    for (let id = 2; id <= 10; id++) {
      latest.push({ id });
    }
    expect(started).toEqual([1]);
    latest.done(1);
    latest.done(10);
    expect(started).toEqual([1, 10]);
  });

  it('ignores a finish it does not know', () => {
    const { latest, started } = queue();
    latest.push({ id: 1 });
    latest.push({ id: 2 });
    latest.done(7);
    expect(started).toEqual([1]);
  });
});
