import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ['source'],
    alias: {
      '@modules': fileURLToPath(new URL('./src/modules', import.meta.url)),
      '@platform': fileURLToPath(new URL('./src/platform', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:15680', '/healthz': 'http://127.0.0.1:15680' },
  },
  build: { sourcemap: true, chunkSizeWarningLimit: 800 },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
