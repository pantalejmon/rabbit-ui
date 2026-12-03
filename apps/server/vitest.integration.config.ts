import { defineConfig } from 'vitest/config';

// Runs against the live brokers started with `pnpm broker:up` (see dev/docker-compose.yml).
export default defineConfig({
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'] } },
  test: {
    include: ['test/**/*.it.test.ts'],
    testTimeout: 30_000,
  },
});
