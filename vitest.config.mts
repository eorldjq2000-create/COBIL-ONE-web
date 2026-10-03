import { defineConfig } from 'vitest/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      thresholds: {
        statements: 32,
        branches: 31,
        functions: 17,
        lines: 33,
      },
    },
  },
  resolve: {
    alias: {
      '@': resolve(rootDir, './src'),
    },
  },
});
