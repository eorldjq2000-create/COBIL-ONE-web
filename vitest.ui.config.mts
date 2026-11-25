import { defineConfig } from 'vitest/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: [
      'src/lib/v2/**/*.test.ts',
      'src/lib/v2/**/*.ui.test.tsx',
      'src/hooks/v2/**/*.test.ts',
      'src/app/**/hr/contracts/**/*.test.tsx',
      'src/app/**/__tests__/*.ui.test.tsx',
      'src/components/**/__tests__/*.ui.test.tsx',
      'src/hooks/**/__tests__/*.ui.test.tsx',
    ],
    fileParallelism: false,
    restoreMocks: true,
  },
  resolve: { alias: { '@': resolve(rootDir, 'src') } },
});
