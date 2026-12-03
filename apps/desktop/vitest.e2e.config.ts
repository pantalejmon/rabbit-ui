import { defineConfig } from 'vitest/config';

/** Starts the built app (`pnpm build` first); on Linux without a display, under `xvfb-run`. */
export default defineConfig({
  test: { include: ['e2e/**/*.e2e.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
});
