import { describe, expect, it } from 'vitest';
import { LatestOnlyQueue } from '../src/modules/topology/canvas/layout-queue';

function queue() {
  const started: number[] = [];
  const dropped: number[] = [];
  const q = new LatestOnlyQueue<{ id: number }>(
    (j) => started.push(j.id),
    (j) => dropped.push(j.id),
  );
  return { q, started, dropped };
}

describe('LatestOnlyQueue', () => {
  it('starts a job at once when nothing runs', () => {
    const { q, started } = queue();
    q.push({ id: 1 });
    expect(started).toEqual([1]);
  });

  it('keeps only the newest waiting job and starts it when the running one is done', () => {
    const { q, started, dropped } = queue();
    q.push({ id: 1 });
    q.push({ id: 2 });
    q.push({ id: 3 });
    expect(dropped).toEqual([2]);
    q.done(1);
    expect(started).toEqual([1, 3]);
  });

  it('never interrupts the running job, so a busy structure still gets laid out', () => {
    const { q, started } = queue();
    q.push({ id: 1 });
    for (let id = 2; id <= 10; id++) {
      q.push({ id });
    }
    expect(started).toEqual([1]);
    q.done(1);
    q.done(10);
    expect(started).toEqual([1, 10]);
  });

  it('ignores a finish it does not know', () => {
    const { q, started } = queue();
    q.push({ id: 1 });
    q.push({ id: 2 });
    q.done(7);
    expect(started).toEqual([1]);
  });
});
