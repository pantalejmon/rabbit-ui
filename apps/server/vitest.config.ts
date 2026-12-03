import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'] } },
  test: {
    include: ['test/**/*.test.ts'],
    // *.it.test.ts need the dev brokers – `pnpm test:integration`
    exclude: [...configDefaults.exclude, 'test/**/*.it.test.ts'],
  },
});
