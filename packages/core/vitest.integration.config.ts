import { defineConfig } from 'vitest/config';

// Runs against a live broker started with `pnpm broker:up` (see dev/docker-compose.yml).
export default defineConfig({
  test: {
    include: ['test/**/*.it.test.ts'],
    testTimeout: 20_000,
    // The files share one broker and create and delete queues; in parallel, a test that lists all
    // queues twice (paging) sees another file's queue appear between the two reads.
    fileParallelism: false,
  },
});
