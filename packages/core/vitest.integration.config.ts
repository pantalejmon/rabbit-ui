import { defineConfig } from 'vitest/config';

// Runs against a live broker started with `pnpm broker:up` (see dev/docker-compose.yml).
export default defineConfig({
  test: {
    include: ['test/**/*.it.test.ts'],
    testTimeout: 20_000,
  },
});
